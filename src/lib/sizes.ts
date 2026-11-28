/**
 * Size-group handling. Knitting patterns write per-size numbers in several styles:
 *   "Cast on 80 (88, 96, 104) sts"     first size, then the rest in brackets
 *   "Cast on 80 [88, 96, 104] sts"
 *   "Cast on 80 (88) 96 (104) 112 sts" alternating sizes in parentheses
 *   "Cast on 80-88-96-104 sts"         dash separated
 *   table rows (tab-separated cells from the extractor), one cell per size
 */

// One value inside a size group: 12, 10.5, 1½, 1 1/2, 3/4, 0, -, –, —, n/a.
// Optional trailing unit like cm, in, ", mm, g, m, yds, sts.
const NUM = String.raw`(?:\d+(?:[.,]\d+)?(?:\s\d\/\d|[½¼¾⅛⅜⅝⅞⅓⅔])?|\d\/\d|[½¼¾⅛⅜⅝⅞⅓⅔])`;
const UNIT = String.raw`(?:\s?(?:cm|mm|in|"|”|m|g|yds?|sts?)\b|"|”)?`;
const VAL = String.raw`(?:${NUM}${UNIT}|[-–—]|n\/a)`;

/** Matches `V (V, V, …)` or `V [V, V, …]` (also `;` or `/` separators inside). */
export const GROUP_RE = new RegExp(
  String.raw`(?<![\d.,])(${VAL})\s*([\(\[])\s*(${VAL}(?:\s*[,;/]\s*${VAL})*)\s*[\)\]]`,
  'g',
);

// In alternating and dash styles the unit follows the whole group ("88 (96) 104 cm"),
// so values are bare numbers. Dash style has no "-" placeholder (it's the separator).
const NUMU = NUM;
const AV = String.raw`(?:${NUM}|[-–—]|n\/a)`;
/** Alternating style: 88 (96) 104 (112) 120 — any length, used for counting. */
const ALT_ANY_RE = new RegExp(String.raw`(?<![\d.,])${AV}\s*\(\s*${AV}\s*\)(?:\s*${AV}(?:\s*\(\s*${AV}\s*\))?)+`, 'g');
/** Dash style: 92-100-108-116 — any length ≥ 3, used for counting. */
const DASH_ANY_RE = new RegExp(String.raw`(?<![\d.,\w])${NUMU}(?:\s*[-–]\s*${NUMU}){2,}(?![\d.,])`, 'g');

const exactCache = new Map<number, RegExp[]>();
/** Regexes that match a size group with exactly n values, in each supported style. */
function exactRegexes(n: number): RegExp[] {
  let res = exactCache.get(n);
  if (res) return res;
  res = [GROUP_RE];
  if (n >= 3) {
    let alt = String.raw`(?<![\d.,])(${AV})`;
    for (let i = 1; i < n; i++) alt += i % 2 ? String.raw`\s*\(\s*(${AV})\s*\)` : String.raw`\s*(${AV})`;
    // must not continue with more values (that would be a group for more sizes)
    alt += n % 2 ? String.raw`(?![\d.,½¼¾]|\s*\(\s*${AV}\s*\))` : String.raw`(?![\d.,½¼¾]|\s*\d)`;
    res.push(new RegExp(alt, 'g'));
    let dash = String.raw`(?<![\d.,\w])(${NUMU})`;
    for (let i = 1; i < n; i++) dash += String.raw`\s*[-–]\s*(${NUMU})`;
    dash += String.raw`(?![\d.,]|\s*[-–]\s*\d)`;
    res.push(new RegExp(dash, 'g'));
  }
  exactCache.set(n, res);
  return res;
}

export interface Segment {
  kind: 'text' | 'size';
  text: string;
  values?: string[];
}

function splitValues(first: string, rest: string): string[] {
  return [first, ...rest.split(/\s*[,;/]\s*/)].map((v) => v.trim());
}

/** Table rows come from the extractor as tab-separated cells: "Chest\t88\t96\t104". */
export function tableCells(text: string): string[] | null {
  if (!text.includes('\t')) return null;
  return text.split('\t').map((c) => c.trim());
}

/** Count of values for every size group in a piece of text (used to infer number of sizes). */
export function groupCounts(text: string): number[] {
  const out: number[] = [];
  const cells = tableCells(text);
  if (cells) {
    const values = /[A-Za-z]{2}/.test(cells[0]) || cells[0] === '' ? cells.slice(1) : cells;
    if (values.length >= 2 && values.every((v) => /\d/.test(v) || isNotApplicable(v))) out.push(values.length);
    return out;
  }
  // the alternating style contains pieces that look like "5 (5)", so count it first and skip what it covers
  const taken: [number, number][] = [];
  for (const m of text.matchAll(ALT_ANY_RE)) {
    out.push(m[0].replace(/[()]/g, '|').split('|').filter((v) => v.trim()).length);
    taken.push([m.index!, m.index! + m[0].length]);
  }
  const free = (i: number) => !taken.some(([a, b]) => i >= a && i < b);
  for (const m of text.matchAll(GROUP_RE)) if (free(m.index!)) out.push(splitValues(m[1], m[3]).length);
  for (const m of text.matchAll(DASH_ANY_RE)) if (free(m.index!)) out.push(m[0].split(/\s*[-–]\s*/).length);
  return out;
}

/**
 * Split text into plain segments and size segments. Only groups with exactly
 * `sizeCount` values are treated as size groups, so things like "k2 (see chart)"
 * or "(RS)" are left alone.
 */
export function segment(text: string, sizeCount: number): Segment[] {
  const cells = tableCells(text);
  if (cells) {
    if (sizeCount >= 2 && cells.length === sizeCount + 1) {
      const label = cells[0] ? cells[0].replace(/[\s:]+$/, '') + ': ' : '';
      return [{ kind: 'text', text: label }, { kind: 'size', text: cells.slice(1).join(' · '), values: cells.slice(1) }];
    }
    if (sizeCount >= 2 && cells.length === sizeCount) return [{ kind: 'size', text: cells.join(' · '), values: cells }];
    text = cells.filter(Boolean).join('  ');
  }

  const found: { start: number; end: number; values: string[] }[] = [];
  if (sizeCount >= 2) {
    exactRegexes(sizeCount).forEach((re, k) => {
      for (const m of text.matchAll(re)) {
        const values = k === 0 ? splitValues(m[1], m[3]) : m.slice(1, sizeCount + 1).map((v) => v.trim());
        if (values.length !== sizeCount) continue;
        found.push({ start: m.index!, end: m.index! + m[0].length, values });
      }
    });
  }
  // keep the earliest, longest non-overlapping matches
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const segs: Segment[] = [];
  let last = 0;
  for (const f of found) {
    if (f.start < last) continue;
    if (f.start > last) segs.push({ kind: 'text', text: text.slice(last, f.start) });
    segs.push({ kind: 'size', text: text.slice(f.start, f.end), values: f.values });
    last = f.end;
  }
  if (last < text.length) segs.push({ kind: 'text', text: text.slice(last) });
  return segs;
}

/** True when a value means "this size doesn't do this step". */
export function isNotApplicable(v: string) {
  return /^([-–—]|n\/a|)$/i.test(v.trim());
}

/** Plain-text version of an instruction for one size. */
export function resolveForSize(text: string, sizeCount: number, sizeIndex: number): string {
  return segment(text, sizeCount)
    .map((s) => (s.kind === 'size' ? s.values![sizeIndex] ?? s.text : s.text))
    .join('');
}

/**
 * Whether a step applies to the chosen size. Steps where every size group reads
 * "-" / "0" for this size, or which say "for size(s) X only" and don't list it,
 * are considered not applicable.
 */
export function appliesToSize(text: string, sizes: string[], sizeIndex: number): boolean {
  const segs = segment(text, sizes.length).filter((s) => s.kind === 'size');
  if (segs.length && segs.every((s) => isNotApplicable(s.values![sizeIndex]))) return false;

  const only = text.match(/\b(?:for\s+)?sizes?\s+([^.:]*?)\s+only\b/i);
  if (only) {
    const listed = only[1]
      .split(/\s*(?:,|&|\band\b|\bor\b|\/)\s*/i)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const name = sizes[sizeIndex]?.toLowerCase();
    if (listed.length && name && listed.some((l) => l.length <= 12) && !listed.includes(name)) return false;
  }
  return true;
}

/**
 * Parse the size list from a line such as
 *   "Sizes: XS (S, M, L, XL)"  "Size 1 [2, 3, 4]"  "Sizes: S, M, L"  "To fit: Child (Adult)"
 * Returns null if it doesn't look like a size list.
 */
export function parseSizeList(raw: string): string[] | null {
  const s = raw.trim().replace(/[.:;]$/, '').trim();
  // alternating style: XS (S) M (L) XL (2XL) 3XL
  if (/^[^()\[\],]+\([^(),]+\)\s*[^(),]+/.test(s) && !/\([^)]*,/.test(s)) {
    const list = s.replace(/[()]/g, ' ').trim().split(/\s+/);
    if (list.length >= 3 && list.length <= 14 && list.every((x) => x.length <= 6)) return list;
  }
  // dash style: S - M - L - XL
  if (/^\S{1,6}(\s*[-–]\s*\S{1,6}){2,}$/.test(s)) return s.split(/\s*[-–]\s*/);
  // table header cells
  const cells = tableCells(s);
  if (cells) {
    const list = cells.filter(Boolean);
    return list.length >= 2 && list.every((x) => x.length <= 12) ? list : null;
  }
  const paren = s.match(/^([^\(\[]+?)\s*[\(\[]\s*([^\)\]]+)\s*[\)\]]\s*(.*)$/);
  let list: string[];
  if (paren && paren[1].split(/\s+/).length <= 3) {
    list = [paren[1], ...paren[2].split(/\s*[,;]\s*/)];
    // trailing unit after the bracket, e.g. 18 [20, 22] in  →  "18 in", "20 in", …
    const unit = paren[3].replace(/^[\s/]+|[\s.]+$/g, '');
    if (/^(in(?:ches)?|cm|"|”|mos?|months?|yrs?|years?)$/i.test(unit)) list = list.map((x) => `${x.trim()}${unit.length > 1 ? ' ' : ''}${unit}`);
    else if (unit && !/^[\/]/.test(paren[3].trim()) && unit.length > 3) return null;
  } else if (/[,\/]/.test(s)) {
    list = s.split(/\s*[,\/]\s*|\s+and\s+/);
  } else {
    return null;
  }
  list = list.map((x) => x.trim().replace(/^(and|&)\s+/i, '')).filter(Boolean);
  // sizes are short labels: "XS", "2XL", "34", "6-12 mo", "Child"
  if (list.length < 2 || list.length > 14 || list.some((x) => x.length > 16)) return null;
  return list;
}
