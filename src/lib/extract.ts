import type { Line } from './types';

// Minimal structural types so this works with both the browser and Node builds of pdf.js.
interface TextItem { str: string; transform: number[]; width: number; height: number; fontName: string; hasEOL?: boolean }
interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<{
    getTextContent(): Promise<{ items: any[]; styles: Record<string, { fontFamily: string }> }>;
    commonObjs?: any;
  }>;
}

/**
 * Rebuild reading-order lines from a PDF. Items are grouped by baseline,
 * sorted left→right, and joined with spaces where there's a visible gap.
 * Two-column pages are detected and read column by column.
 */
export async function extractLines(doc: PdfDoc): Promise<Line[]> {
  const pageLines: Line[][] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // Real font names (e.g. "Helvetica-Bold") are only available once fonts are loaded.
    const realNames: Record<string, string> = {};
    try {
      await (page as any).getOperatorList();
      for (const name of Object.keys(content.styles)) {
        const f = (page as any).commonObjs?.has?.(name) ? (page as any).commonObjs.get(name) : null;
        if (f?.name) realNames[name] = f.name;
      }
    } catch { /* bold detection is best-effort */ }
    const items = (content.items as TextItem[]).filter((i) => typeof i.str === 'string' && i.str.length);
    const fontIsBold = (name: string) => {
      const fam = content.styles[name]?.fontFamily ?? '';
      return /bold|black|heavy|semibold|demi/i.test((realNames[name] ?? name) + ' ' + fam);
    };

    // Detect two columns: many items start right of the page midline with a clear gutter.
    const xs = items.map((i) => i.transform[4]);
    const maxX = Math.max(0, ...items.map((i) => i.transform[4] + i.width));
    const mid = maxX / 2;
    const leftOnly = items.filter((i) => i.transform[4] + i.width < mid - 5).length;
    const rightOnly = items.filter((i) => i.transform[4] > mid + 5).length;
    const crossing = items.length - leftOnly - rightOnly;
    const twoCol = items.length > 30 && leftOnly > items.length * 0.3 && rightOnly > items.length * 0.3 && crossing < items.length * 0.08;
    void xs;

    const columns = twoCol
      ? [items.filter((i) => i.transform[4] < mid), items.filter((i) => i.transform[4] >= mid)]
      : [items];

    const lines: Line[] = [];
    for (const col of columns) {
      const sorted = [...col].sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
      const rows: TextItem[][] = [];
      for (const it of sorted) {
        const h = Math.abs(it.transform[3]) || it.height || 10;
        const row = rows[rows.length - 1];
        if (row && Math.abs(row[0].transform[5] - it.transform[5]) < h * 0.45) row.push(it);
        else rows.push([it]);
      }
      let prevY: number | null = null;
      for (const row of rows) {
        row.sort((a, b) => a.transform[4] - b.transform[4]);
        let text = '';
        let endX = -Infinity;
        let size = 0;
        let boldChars = 0;
        let chars = 0;
        for (const it of row) {
          const h = Math.abs(it.transform[3]) || it.height || 10;
          const x = it.transform[4];
          if (text && x - endX > h * 0.18 && !text.endsWith(' ') && !it.str.startsWith(' ')) text += ' ';
          text += it.str;
          endX = x + it.width;
          size = Math.max(size, h);
          const n = it.str.trim().length;
          chars += n;
          if (fontIsBold(it.fontName)) boldChars += n;
        }
        text = text.replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const y = row[0].transform[5];
        lines.push({ text, page: p, size, y, gapBefore: prevY === null ? 0 : prevY - y, bold: chars > 0 && boldChars / chars > 0.6 });
        prevY = y;
      }
    }
    pageLines.push(lines);
  }

  return removeRunningHeaders(pageLines).flat();
}

/** Drop page numbers and lines repeated on most pages (copyright footers, running titles). */
function removeRunningHeaders(pages: Line[][]): Line[][] {
  const norm = (t: string) => t.toLowerCase().replace(/\d+/g, '#').trim();
  // footer text glued to a page number on the same baseline: "© 2026 Me   Page 3"
  pages = pages.map((ls) => ls.map((l) => ({ ...l, text: l.text.replace(/\s+(?:page\s*)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?$/i, (m) => (/page|of|\//i.test(m) ? '' : m)) })));
  const counts = new Map<string, number>();
  if (pages.length >= 2) {
    for (const lines of pages) {
      const seen = new Set<string>();
      // only consider the first/last 3 lines of each page
      for (const l of [...lines.slice(0, 3), ...lines.slice(-3)]) seen.add(norm(l.text));
      for (const k of seen) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const threshold = pages.length <= 3 ? pages.length : Math.ceil(pages.length * 0.5);
  return pages.map((lines, pi) =>
    lines.filter((l, i) => {
      if (/^(page\s*)?\d{1,3}(\s*(of|\/)\s*\d{1,3})?$/i.test(l.text)) return false;
      const bottom = i >= lines.length - 2;
      if (bottom && /(©|\(c\)|copyright|all rights reserved|for personal use)/i.test(l.text) && l.text.length < 160) return false;
      const edge = i < 3 || i >= lines.length - 3;
      // keep the title on page 1 even if it's repeated as a running header
      if (edge && (counts.get(norm(l.text)) ?? 0) >= threshold && !(pi === 0 && i === 0)) return false;
      return true;
    }),
  );
}
