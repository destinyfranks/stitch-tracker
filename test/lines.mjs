import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createServer } from 'vite';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { extractLines } = await server.ssrLoadModule('/src/lib/extract.ts');
const doc = await getDocument({ data: new Uint8Array(await readFile(process.argv[2])), verbosity: 0 }).promise;
for (const l of await extractLines(doc)) console.log(l.page, l.size.toFixed(1), l.gapBefore.toFixed(1), l.bold ? 'B' : ' ', l.text);
await server.close();
