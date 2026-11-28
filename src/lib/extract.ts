import type { Cell, Line } from './types';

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
    const numeric = (i: TextItem) => /^[\s\d.,/()\-–—"”'cmin½¼¾]*$/.test(i.str);
    const rightItems = items.filter((i) => i.transform[4] > mid + 5);
    const rightNumeric = rightItems.filter(numeric).length / Math.max(1, rightItems.length);
    const twoCol = items.length > 30 && leftOnly > items.length * 0.3 && rightOnly > items.length * 0.3 && crossing < items.length * 0.08 && rightNumeric < 0.4;
    void xs;

    const columns = twoCol
      ? [items.filter((i) => i.transform[4] < mid), items.filter((i) => i.transform[4] >= mid)]
      : [items];

    const lines: Line[] = [];
    for (const col of columns) {
      const sorted = [...col].sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4]);
      const rows: { items: TextItem[]; y: number }[] = [];
      for (const it of sorted) {
        const h = Math.abs(it.transform[3]) || it.height || 10;
        const row = rows[rows.length - 1];
        if (row && Math.abs(row.y - it.transform[5]) < h * 0.4) {
          row.items.push(it);
          row.y = row.items.reduce((a, b) => a + b.transform[5], 0) / row.items.length;
        } else rows.push({ items: [it], y: it.transform[5] });
      }
      const colLines: Line[] = [];
      let prevY: number | null = null;
      for (const { items: row, y } of rows) {
        row.sort((a, b) => a.transform[4] - b.transform[4]);
        const cells: Cell[] = [];
        let size = 0;
        let boldChars = 0;
        const fontChars = new Map<string, number>();
        let chars = 0;
        for (const it of row) {
          // pdf.js emits blank spacer items for wide gaps; the gap itself is what we measure
          if (!it.str.trim()) continue;
          const h = Math.abs(it.transform[3]) || it.height || 10;
          const x = it.transform[4];
          const cell = cells[cells.length - 1];
          const gap = cell ? x - cell.end : Infinity;
          if (cell && gap < h * 1.1) {
            if (gap > h * 0.18 && !cell.text.endsWith(' ') && !it.str.startsWith(' ')) cell.text += ' ';
            cell.text += it.str;
            cell.end = Math.max(cell.end, x + it.width);
          } else {
            cells.push({ x, end: x + it.width, text: it.str });
          }
          size = Math.max(size, h);
          const n = it.str.trim().length;
          chars += n;
          if (fontIsBold(it.fontName)) boldChars += n;
          const fam = fontFamily(realNames[it.fontName] ?? content.styles[it.fontName]?.fontFamily ?? it.fontName);
          fontChars.set(fam, (fontChars.get(fam) ?? 0) + n);
        }
        for (const c of cells) c.text = c.text.replace(/\s+/g, ' ').trim();
        const kept = cells.filter((c) => c.text);
        if (!kept.length) continue;
        colLines.push({
          text: kept.map((c) => c.text).join(kept.length > 1 ? '\t' : ''),
          cells: kept.length > 1 ? kept : undefined,
          x0: kept[0].x,
          x1: kept[kept.length - 1].end,
          page: p, size, y,
          gapBefore: prevY === null ? 0 : prevY - y,
          bold: chars > 0 && boldChars / chars > 0.6,
          font: [...fontChars.entries()].sort((a, b) => b[1] - a[1])[0]?.[0],
        });
        prevY = y;
      }
      lines.push(...rebuildTables(colLines));
    }
    pageLines.push(lines);
  }

  return removeRunningHeaders(pageLines).flat();
}

/** Drop page numbers and lines repeated on most pages (copyright footers, running titles). */
function removeRunningHeaders(pages: Line[][]): Line[][] {
  const norm = (t: string) => t.toLowerCase().replace(/\d+/g, '#').trim();
  // footer text glued to a page number on the same baseline: "© 2026 Me   Page 3"
  // Only on the first/last lines of a page, and never inside table rows ("116 / 46" is a measurement).
  pages = pages.map((ls) => ls.map((l, i) => {
    const edge = i < 2 || i >= ls.length - 2;
    if (!edge || l.text.includes('\t')) return l;
    return { ...l, text: l.text.replace(/\s+(?:page\s*\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?|\d{1,3}\s*(?:of|\/)\s*\d{1,3})$/i, '') };
  }));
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

/**
 * Measurement tables come out of the PDF as one line per baseline, which breaks
 * apart cells that wrap onto two lines. Rebuild logical rows: a label in the first
 * column starts a row, and wrapped fragments in other columns are attached to the
 * nearest labelled line whose cell in that column is empty.
 * Output rows are tab-separated: "Sleeve circ.\t36 cm / 14 in\t38 cm / 15 in…".
 */
export function rebuildTables(lines: Line[]): Line[] {
  const out: Line[] = [];
  let i = 0;
  while (i < lines.length) {
    const first = lines[i];
    if ((first.cells?.length ?? 0) < 3) { out.push(first); i++; continue; }
    const run = [first];
    const above = out[out.length - 1];
    if (above && above.page === first.page && first.gapBefore < first.size * 1.6 && !above.cells && isLabelLine(above, first)) run.unshift(out.pop()!);
    let j = i + 1;
    while (j < lines.length) {
      const n = lines[j];
      // tables are uniform text; a bigger font or a wide gap means the table ended
      if (n.gapBefore > first.size * 2.8 || n.gapBefore < 0 || n.size > first.size * 1.15) break;
      if ((n.cells?.length ?? 0) >= 2 || alignsWith(n, run)) { run.push(n); j++; } else break;
    }
    out.push(...mergeRun(run));
    i = j;
  }
  return out;
}

const cellsOf = (l: Line): Cell[] => l.cells ?? [{ x: l.x0 ?? 0, end: l.x1 ?? l.x0 ?? 0, text: l.text }];

function alignsWith(l: Line, run: Line[]) {
  // a single wrapped fragment sitting under one of the run's columns
  if (l.x0 === undefined || l.text.length > 24) return false;
  const mid = (l.x0 + (l.x1 ?? l.x0)) / 2;
  const centers = run.flatMap((r) => (r.cells ?? []).slice(1).map((c) => (c.x + c.end) / 2));
  if (centers.some((c) => Math.abs(c - mid) < l.size * 1.5)) return true;
  // a row label on its own line, left of every value column (its values wrapped above/below)
  return run.some((r) => r.cells) && isLabelLine(l, ...run);
}

/** A short text line sitting in the label column of the table formed by `rows`. */
function isLabelLine(l: Line, ...rows: Line[]) {
  if (l.x0 === undefined || !/[A-Za-z]{2}/.test(l.text) || l.text.length > 30) return false;
  const multi = rows.filter((r) => r.cells);
  const digitCells = multi.flatMap((r) => r.cells!.filter((c) => /\d/.test(c.text)));
  const firstCol = Math.min(...(digitCells.length ? digitCells : multi.flatMap((r) => r.cells!)).map((c) => c.x));
  if ((l.x1 ?? l.x0) >= firstCol - l.size * 0.5) return false;
  // if the table already has a label column, the line must line up with it (not a heading at the page margin)
  const labelXs = [...rows.filter((r) => !r.cells && r !== l).map((r) => r.x0!), ...multi.map((r) => r.cells![0].x).filter((x) => x < firstCol - l.size)];
  if (labelXs.length) return Math.abs(Math.min(...labelXs) - l.x0) < l.size * 1.5;
  return true;
}

function mergeRun(run: Line[]): Line[] {
  const size = [...run.map((l) => l.size)].sort((a, b) => a - b)[Math.floor(run.length / 2)];
  const left = Math.min(...run.map((l) => (l.cells?.[0]?.x ?? l.x0 ?? 0)));
  const isLabel = (c: Cell) => c.x < left + size * 1.5 && /[A-Za-z]{2}/.test(c.text);

  // column centres from all non-label cells
  const centers: number[] = [];
  for (const l of run) for (const c of cellsOf(l)) if (!isLabel(c)) centers.push((c.x + c.end) / 2);
  centers.sort((a, b) => a - b);
  const cols: number[][] = [];
  for (const c of centers) {
    const last = cols[cols.length - 1];
    if (last && c - last[last.length - 1] < size * 2.2) last.push(c);
    else cols.push([c]);
  }
  const colX = cols.map((c) => c.reduce((a, b) => a + b, 0) / c.length);
  const colOf = (c: Cell) => {
    const mid = (c.x + c.end) / 2;
    let best = 0;
    colX.forEach((x, k) => { if (Math.abs(x - mid) < Math.abs(colX[best] - mid)) best = k; });
    return best;
  };

  interface Row { label: string; y: number; parts: { y: number; text: string }[][]; page: number; size: number; gapBefore: number; bold: boolean; own: Set<number> }
  const rows: Row[] = [];
  const pending: { line: Line; cells: Cell[] }[] = [];
  for (const l of run) {
    const cells = cellsOf(l);
    const label = cells.find(isLabel);
    if (label) {
      const row: Row = { label: label.text, y: l.y, parts: colX.map(() => []), page: l.page, size: l.size, gapBefore: l.gapBefore, bold: l.bold, own: new Set() };
      for (const c of cells) if (c !== label) { const k = colOf(c); row.parts[k].push({ y: l.y, text: c.text }); row.own.add(k); }
      rows.push(row);
    } else pending.push({ line: l, cells });
  }

  // lines without a label: wrapped fragments, or a header row (e.g. the size names)
  const standalone: Row[] = [];
  for (const { line, cells } of pending) {
    const ks = cells.map(colOf);
    // the row whose cells this line fills: empty there, or ending mid-value ("48 - 36 / 19 -") just above
    const unfinished = (r: Row) => r.y > line.y && ks.every((k) => {
      const last = r.parts[k][r.parts[k].length - 1]?.text ?? '';
      return /[-–\/,(]\s*$/.test(last) || !r.own.has(k);
    });
    const near = rows
      .filter((r) => Math.abs(r.y - line.y) < size * 1.6 && (ks.every((k) => !r.own.has(k)) || unfinished(r)))
      .sort((a, b) => Math.abs(a.y - line.y) - Math.abs(b.y - line.y))[0];
    const target = near ?? { label: '', y: line.y, parts: colX.map(() => []), page: line.page, size: line.size, gapBefore: line.gapBefore, bold: line.bold, own: new Set<number>() };
    cells.forEach((c, n) => target.parts[ks[n]].push({ y: line.y, text: c.text }));
    if (!near) standalone.push(target);
  }

  return [...rows, ...standalone]
    .sort((a, b) => b.y - a.y)
    .map((r, n, arr) => ({
      text: [r.label, ...r.parts.map((p) => joinWrapped(p.sort((a, b) => b.y - a.y).map((x) => x.text)))].join('\t'),
      page: r.page,
      size: r.size,
      y: r.y,
      gapBefore: n === 0 ? r.gapBefore : arr[n - 1].y - r.y,
      bold: r.bold,
    }));
}

/** Join the lines of a wrapped cell: "88 cm" + "34¾ in" → "88 cm / 34¾ in", other text with a space. */
function joinWrapped(parts: string[]) {
  return parts.reduce((acc, p) => {
    if (!acc) return p;
    const units = /(cm|mm|in|"|”|g|m|yds?|oz)\.?$/i.test(acc) && /^[\d½¼¾(]/.test(p);
    return acc + (units ? ' / ' : ' ') + p;
  }, '');
}

/** "ABCDEF+Montserrat-SemiBold" → "montserrat" (family only, so bold/italic of the body font don't count as different). */
export function fontFamily(name: string) {
  return name.replace(/^[A-Z]{6}\+/, '').split(/[-,]/)[0].replace(/(MT|PS|Std|Pro)$/,'').toLowerCase().trim();
}
