import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { extractLines } from './extract';
import { parsePattern } from './parse';
import type { Pattern } from './types';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export function openPdf(bytes: Uint8Array) {
  // pdf.js transfers the buffer to its worker, so hand it a copy
  return pdfjs.getDocument({ data: bytes.slice() }).promise;
}

export async function patternFromPdf(bytes: Uint8Array, fileName: string): Promise<Pattern> {
  const doc = await openPdf(bytes);
  try {
    const lines = await extractLines(doc as any);
    if (!lines.length) throw new Error('No text found in this PDF. It may be a scanned image — try a PDF with selectable text.');
    return parsePattern(lines, fileName, doc.numPages);
  } finally {
    doc.destroy();
  }
}
