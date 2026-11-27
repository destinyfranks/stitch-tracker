import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractLines } from '../src/lib/extract';
import { parsePattern } from '../src/lib/parse';

export async function loadPatternFromBytes(data: Uint8Array, name: string) {
  const doc = await getDocument({ data, useSystemFonts: false, verbosity: 0 } as any).promise;
  const lines = await extractLines(doc as any);
  return parsePattern(lines, name.split('/').pop()!, doc.numPages);
}
