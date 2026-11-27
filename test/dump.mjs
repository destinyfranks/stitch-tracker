// Usage: node test/dump.mjs file.pdf  — prints the parsed pattern (dev helper)
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { loadPatternFromBytes } = await server.ssrLoadModule('/test/node-loader.ts');
const p = await loadPatternFromBytes(new Uint8Array(await readFile(process.argv[2])), process.argv[2]);
console.log(JSON.stringify(p, (k, v) => (k === 'id' ? undefined : v), 1).replace(/\n\s*/g, ' ').replace(/\{ "kind"/g, '\n  { "kind"').replace(/\{ "title"/g, '\n{ "title"'));
await server.close();
