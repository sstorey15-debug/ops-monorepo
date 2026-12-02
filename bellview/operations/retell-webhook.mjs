import { createServer } from 'node:http';
import { readFileSync, writeFileSync, lstatSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import Retell from 'retell-sdk';
import { openStore } from './store.mjs';
import { requireId } from './ingest.mjs';
import { initializeWebhookStore, prepareEvent, acceptEvent, drainEvents, flushSuppressions, webhookStatus, exportReviewQueue, WebhookInputError } from './webhook-store.mjs';

export const webhookPaths = Object.freeze(['/api/webhooks/retell', '/webhooks/retell']);

export function loadConfig(path) {
  if (!path) throw new Error('Set BELLVIEW_WEBHOOK_CONFIG to an absolute JSON path');
  if (!isAbsolute(path)) throw new Error('Use an absolute configuration path');
  const config = JSON.parse(readFileSync(path,'utf8'));
  if (!isAbsolute(config.databasePath ?? '') || !['actual','synthetic'].includes(config.source)) throw new Error('Configure a persistent private database and source');
  if (!config.agents || Array.isArray(config.agents) || !Object.keys(config.agents).length) throw new Error('Configure allowed agents');
  for (const [id, binding] of Object.entries(config.agents)) {
    requireId(id,'allowed agent ID');
    if (!binding || typeof binding.internalTest !== 'boolean') throw new Error('Each agent needs an explicit internalTest binding');
  }
  if (Object.values(config.agents).some(binding => !binding.internalTest)) {
    if (!isAbsolute(config.dncPath ?? '')) throw new Error('Production agents require the owner dialer DNC path');
    const file = lstatSync(config.dncPath);
    if (!file.isFile() || (file.mode & 0o077)) throw new Error('DNC file must exist with mode 0600');
  }
  config.host ??= '127.0.0.1';
  config.port ??= 3100;
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('Invalid webhook port');
  return config;
}

export function runtimeKey(env = process.env) {
  const key = env.RETELL_WEBHOOK_API_KEY || env.RETELL_API_KEY;
  if (!key || /placeholder|proxy|secret:|^secret_/i.test(key)) throw new Error('A real Retell webhook-badged key must be available locally on the server');
  return key;
}

function reply(res, code, body) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (body !== undefined) {
    res.setHeader('Content-Type','application/json');
    res.writeHead(code).end(JSON.stringify(body));
  } else res.writeHead(code).end();
}

async function readBody(req, maxBytes) {
  const buffer = await new Promise((resolve,reject) => {
    const chunks = [];
    let bytes = 0, stopped = false;
    req.on('data',chunk => {
      if (stopped) return;
      bytes += chunk.length;
      if (bytes > maxBytes) {
        stopped = true;
        const error = new Error('Body too large'); error.status = 413; reject(error);
      } else chunks.push(chunk);
    });
    req.on('end',() => { if (!stopped) resolve(Buffer.concat(chunks)); });
    req.on('error',reject);
    req.on('aborted',() => reject(new Error('Request aborted')));
  });
  try { return new TextDecoder('utf-8',{fatal:true}).decode(buffer); }
  catch { throw new WebhookInputError('Invalid UTF-8'); }
}

export function createWebhookServer({ db, config, key, maxBytes = 2*1024*1024, logger = () => {} }) {
  initializeWebhookStore(db);
  let workerFailed = false;
  const work = () => {
    try { flushSuppressions(db,config.dncPath); drainEvents(db); workerFailed = false; }
    catch { workerFailed = true; logger('WEBHOOK_WORKER_FAILED'); }
  };
  // Recover committed work before accepting a new connection.
  work();
  const timer = setInterval(work,1000);
  timer.unref();
  const server = createServer(async (req,res) => {
    try {
      if (req.url === '/healthz' && req.method === 'GET') {
        const status = webhookStatus(db);
        const healthy = !(workerFailed || status.events.dead_letter || status.pendingSuppressions);
        reply(res,healthy ? 200 : 503,{service:'bellview-retell-webhook',status:healthy ? 'ok' : 'attention_required'});
        return;
      }
      if (!webhookPaths.includes(req.url)) { reply(res,404); return; }
      if (req.method !== 'POST') { res.setHeader('Allow','POST'); reply(res,405); return; }
      if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '') ||
          (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity')) { reply(res,415); return; }
      if (Number(req.headers['content-length']) > maxBytes) { reply(res,413); return; }
      const signature = req.headers['x-retell-signature'];
      if (typeof signature !== 'string' || signature.length > 256) { reply(res,401); return; }
      const raw = await readBody(req,maxBytes);
      // Official SDK verifies both raw-body HMAC and the five-minute timestamp.
      if (!await Retell.verify(raw,key,signature)) { reply(res,401); return; }
      let body;
      try { body = JSON.parse(raw); }
      catch { throw new WebhookInputError('Invalid JSON'); }
      const event = prepareEvent(body,config);
      if (!event) { reply(res,204); return; }
      acceptEvent(db,event);
      // An opt-out is committed first, then fsynced to the owner's DNC file.
      // Failure returns 503, retaining the inbox for recovery and Retell retries.
      flushSuppressions(db,config.dncPath);
      reply(res,202);
      setImmediate(work);
    } catch (error) {
      if (error instanceof WebhookInputError) reply(res,error.message === 'Agent not allowed' ? 403 : 400);
      else {
        if (error.status !== 413) workerFailed = true;
        logger(error.status === 413 ? 'WEBHOOK_TOO_LARGE' : 'WEBHOOK_REQUEST_FAILED');
        if (error.status === 413 && !res.headersSent) res.setHeader('Connection','close');
        if (!res.headersSent && !res.destroyed) reply(res,error.status === 413 ? 413 : 503);
      }
    }
  });
  server.requestTimeout = 8000;
  server.headersTimeout = 5000;
  server.keepAliveTimeout = 5000;
  server.on('close',() => clearInterval(timer));
  return server;
}

async function main() {
  const command = process.argv[2];
  if (!command || command === '--help') {
    console.log('BELLVIEW_WEBHOOK_CONFIG=/absolute/config.json npm run webhook:start\nCommands: serve, status, export OUTPUT_JSON, retry\nExport contains private review candidates; it is never imported automatically.');
    return;
  }
  const config = loadConfig(process.env.BELLVIEW_WEBHOOK_CONFIG);
  // Fail before opening a database when local signing material is unavailable.
  const key = command === 'serve' ? runtimeKey() : null;
  const db = openStore(config.databasePath,config.source);
  initializeWebhookStore(db);
  if (command === 'serve') {
    const server = createWebhookServer({db,config,key,logger:code => console.error(code)});
    server.on('error',() => { console.error('WEBHOOK_LISTENER_FAILED'); db.close(); process.exitCode=1; });
    server.listen(config.port,config.host,() => console.log(`Bellview webhook listening on ${config.host}:${config.port}`));
    for (const signal of ['SIGINT','SIGTERM']) process.once(signal,() => {
      server.close(() => { db.close(); });
      setTimeout(() => server.closeAllConnections(),9000).unref();
    });
    return;
  }
  try {
    if (command === 'status') console.log(JSON.stringify(webhookStatus(db)));
    else if (command === 'export' && isAbsolute(process.argv[3] ?? '')) {
      writeFileSync(process.argv[3],JSON.stringify(exportReviewQueue(db),null,2)+'\n',{mode:0o600,flag:'wx'});
      console.log('Private review queue exported; no financial records imported.');
    } else if (command === 'retry') {
      db.prepare("UPDATE retell_webhook_events SET status='pending',attempts=0,error_code=NULL WHERE status='dead_letter'").run();
      flushSuppressions(db,config.dncPath);
      while (drainEvents(db)) { /* bounded attempts eventually quarantine poison events */ }
      console.log(JSON.stringify(webhookStatus(db)));
    } else throw new Error('Invalid webhook command');
  } finally { db.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error('Webhook command failed. Check configuration, local signing key and private storage permissions.'); process.exitCode=1; });
}
