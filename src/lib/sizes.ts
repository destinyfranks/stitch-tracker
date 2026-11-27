/**
 * Size-group handling. Knitting patterns write per-size numbers as
 *   "Cast on 80 (88, 96, 104) sts"   or   "Cast on 80 [88, 96, 104] sts"
 * where the first value is the smallest size and the bracketed values the rest.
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

export interface Segment {
  kind: 'text' | 'size';
  text: string;
  values?: string[];
}

function splitValues(first: string, rest: string): string[] {
  return [first, ...rest.split(/\s*[,;/]\s*/)].map((v) => v.trim());
}

/** Count of values for every size group in a piece of text (used to infer number of sizes). */
export function groupCounts(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(GROUP_RE)) out.push(splitValues(m[1], m[3]).length);
  return out;
}

/**
 * Split text into plain segments and size segments. Only groups with exactly
 * `sizeCount` values are treated as size groups, so things like "k2 (see chart)"
 * or "(RS)" are left alone.
 */
export function segment(text: string, sizeCount: number): Segment[] {
  const segs: Segment[] = [];
  let last = 0;
  if (sizeCount >= 2) {
    for (const m of text.matchAll(GROUP_RE)) {
      const values = splitValues(m[1], m[3]);
      if (values.length !== sizeCount) continue;
      const start = m.index!;
      if (start > last) segs.push({ kind: 'text', text: text.slice(last, start) });
      segs.push({ kind: 'size', text: m[0], values });
      last = start + m[0].length;
    }
  }
  if (last < text.length) segs.push({ kind: 'text', text: text.slice(last) });
  return segs;
}

/** True when a value means "this size doesn't do this step". */
export function isNotApplicable(v: string) {
  return /^([-–—]|n\/a)$/i.test(v.trim());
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
