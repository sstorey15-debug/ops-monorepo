// In-process tripwire for accidental network use in the offline suite.
// This is not an OS sandbox and must not be used to run untrusted code.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns';
import dgram from 'node:dgram';
import {syncBuiltinESMExports} from 'node:module';
const blocked=()=>{throw Object.assign(new Error('Network disabled for Bellview offline checks'),{code:'BELLVIEW_OFFLINE'});};
for(const key of ['RETELL_API_KEY','RETELL_READ_KEY','RETELL_DIAL_KEY']) delete process.env[key];
globalThis.fetch=async()=>blocked();
if(globalThis.WebSocket) globalThis.WebSocket=class {constructor(){blocked();}};
for(const mod of [http,https]) for(const key of ['request','get']) mod[key]=blocked;
net.connect=net.createConnection=net.Socket.prototype.connect=blocked;
tls.connect=blocked;dgram.createSocket=blocked;
for(const key of Object.keys(dns)) if(/^(lookup|resolve|reverse)/.test(key)&&typeof dns[key]==='function') dns[key]=blocked;
for(const key of Object.keys(dns.promises)) if(typeof dns.promises[key]==='function') dns.promises[key]=async()=>blocked();
syncBuiltinESMExports();
