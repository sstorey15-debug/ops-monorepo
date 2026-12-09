import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
export const knowledgeDir = new URL('../knowledge/', import.meta.url);
export const digest = value => createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
export function loadSources() {
  return Object.fromEntries(readdirSync(knowledgeDir).filter(n => n.endsWith('.md')).sort().map(n => [n, readFileSync(new URL(n, knowledgeDir), 'utf8')]));
}
export function section(sources, file, heading) {
  const text = sources[file];
  if (!text) throw new Error(`Missing source: ${file}`);
  const lines = text.split('\n');
  const start = lines.findIndex(line => line === heading);
  if (start < 0) throw new Error(`Missing source section: ${file}: ${heading}`);
  const level = heading.match(/^#+/)[0].length;
  let end = start + 1;
  while (end < lines.length && !(new RegExp(`^#{1,${level}} `)).test(lines[end])) end++;
  return lines.slice(start, end).join('\n').trim();
}
export function provenance(sources) {
  const original = new URL('../../voice/operations/references/original-sales-training.txt', import.meta.url);
  return {
    sources: Object.entries(sources).map(([file, text]) => ({file: `bellview/knowledge/${file}`, sha256: digest(text)})),
    originalTranscript: existsSync(original) ? {status:'available', sha256:digest(readFileSync(original, 'utf8'))} : {status:'missing', expectedSha256:'4a65f9affde9a80f65d89e4ffa8161ed9e4d437510fe4cce16781dc40636b3ce'},
    precedence: ['current owner requirements: accurate automated identity, truthful backend operations, immediate opt-out', 'compliance.md', 'product-knowledge.md (owner correction: exam required)', 'owner-sales-script-2026-12-08.md (authoritative dialogue and tone; conflicting factual examples are source-only)', 'manifest.md conflict resolutions', 'assigned variant', 'shared methodology'],
  };
}
