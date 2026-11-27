import type { InfoBlock, Line, Pattern, Section, Step } from './types';
import { groupCounts, parseSizeList } from './sizes';

let idCounter = 0;
export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}_${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** "Row 1 (RS):", "Rnds 3–5:", "Rows 2 and 4:", "Next row (WS):", "Dec rnd:", "Setup row:" */
const ROW_LABEL_RE =
  /^((?:(?:set[- ]?up|foundation|next|dec(?:rease)?|inc(?:rease)?|buttonhole|turning|short)\s+)?(?:row|rnd|round|r)s?\b\.?(?:\s*\d+[a-z]?(?:\s*(?:[-–—]|to|and|&|,)\s*\d+[a-z]?)*)?(?:\s+and\s+all\s+(?:even|odd|foll(?:owing)?|ws|rs)(?:[- ]numbered)?\s+(?:rows|rnds|rounds))?(?:\s*\([^)]{1,24}\)){0,2})\s*[:.–—-]\s+(.+)$/i;
const ROW_LABEL_WITH_NUM_RE = /^(?:row|rnd|round|r)s?\b\.?\s*\d/i;

const REPEAT_RE = /\b(?:rep(?:eat)?)\b[^.]*?\b(?:\d+(?:\s*[\(\[][^\)\]]*[\)\]])?|once|twice)\s+(?:more\s+)?times?\b|\brep(?:eat)?\s+(?:the\s+)?(?:last\s+)?(?:\d+\s+)?(?:rows?|rnds?|rounds?)\s+\d/i;

const INFO_HEADING_RE =
  /^(materials?|supplies|you will need|yarns?|needles?|hooks?|notions|gauge|tension|sizes?|sizing|size guide|finished (?:measurements|size|dimensions)|measurements|abbreviations?|glossary|stitch(?:es)? (?:guide|glossary|patterns?)|special stitches|techniques|skill level|difficulty|(?:pattern |designer'?s? )?notes?|about(?: this pattern)?|description|copyright|yardage|equipment)\b/i;

const INFO_KV_RE =
  /^(sizes?|finished (?:measurements|size|bust|chest|circumference|length|dimensions)|to fit(?: bust| chest| head| size)?|yarns?|needles?|hooks?|notions|gauge|tension|materials|other materials|yardage|skill level|difficulty|recommended ease|ease)\s*(?:\([^)]*\))?\s*[:\-–]\s*(.+)$/i;

const SECTION_KEYWORD_RE =
  /^(back|front|left front|right front|sleeves?|body|yoke|finishing|cuffs?|legs?|heel(?: flap| turn)?|gusset|foot|toe|brim|crown|collar|neck(?:band| edging)?|edging|border|hood|pockets?|button ?bands?|assembly|blocking|ribbing|instructions|pattern|directions|construction|skirt|bodice|shoulders?|front bands?|i-cord|straps?|hem|mitts?|thumbs?|hand|panel|left|right|cast on|bind off|shape|shaping|divide|join|sole|instep|ears?|tail|pom ?pom|tassels?|fringe)\b/i;

function titleCase(t: string) {
  return t.toLowerCase().replace(/(^|[\s(\-/])(\w)/g, (_, a, c) => a + c.toUpperCase());
}

function median(nums: number[]) {
  if (!nums.length) return 10;
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function isAllCaps(t: string) {
  const letters = t.replace(/[^A-Za-z]/g, '');
  return letters.length >= 3 && letters === letters.toUpperCase();
}

type Level = 0 | 1 | 2; // 0 = not a heading

function headingLevel(l: Line, body: number): Level {
  const t = l.text.replace(/:$/, '').trim();
  if (t.length > 48 || t.split(/\s+/).length > 7) return 0;
  if (/[.,;]$/.test(l.text) || /^\d/.test(t) || ROW_LABEL_WITH_NUM_RE.test(t)) return 0;
  if (/:\s*\S/.test(l.text)) return 0; // "Yarn: Something" – a key/value line, not a heading
  if (!/[A-Za-z]{2}/.test(t)) return 0;
  if (/,/.test(t) || groupCounts(t).length) return 0; // lists like "XS (S, M, L)" aren't headings
  const big = l.size >= body * 1.25;
  const caps = isAllCaps(t);
  if (big || (caps && l.size >= body * 1.05)) return 1;
  if (caps || l.bold || l.size >= body * 1.08) return 2;
  // plain-text heading on its own line like "Sleeves" or "Finishing:"
  if (SECTION_KEYWORD_RE.test(t) && t.split(/\s+/).length <= 4 && l.gapBefore > l.size * 1.3) return 2;
  return 0;
}

interface Para { text: string; page: number }
interface Block { heading?: { text: string; level: Level; page: number }; paras: Para[] }

function joinLine(prev: string, next: string) {
  if (/[A-Za-z]-$/.test(prev) && /^[a-z]/.test(next)) return prev + next;
  return prev + ' ' + next;
}

/** Group lines into heading-delimited blocks of paragraphs. */
function toBlocks(lines: Line[], body: number, startIndex: number): Block[] {
  const blocks: Block[] = [{ paras: [] }];
  const maxLen = new Map<number, number>();
  for (const l of lines) maxLen.set(l.page, Math.max(maxLen.get(l.page) ?? 0, l.text.length));

  let cur: Para | null = null;
  let prev: Line | null = null;
  for (let i = startIndex; i < lines.length; i++) {
    const l = lines[i];
    const lvl = headingLevel(l, body);
    if (lvl) {
      blocks.push({ heading: { text: l.text.replace(/:$/, '').trim(), level: lvl, page: l.page }, paras: [] });
      cur = null;
      prev = l;
      continue;
    }
    const block = blocks[blocks.length - 1];
    const prevShort = prev && prev.text.length < (maxLen.get(prev.page) ?? 80) * 0.7 && /[.:!)\]]$/.test(prev.text);
    const newPara =
      !cur ||
      l.gapBefore > l.size * 1.6 ||
      (prev && prev.page !== l.page && /[.:]$/.test(prev.text)) ||
      ROW_LABEL_RE.test(l.text) ||
      INFO_KV_RE.test(l.text) ||
      /^[•●▪◦‣–]\s/.test(l.text) ||
      prevShort;
    if (newPara) {
      cur = { text: l.text.replace(/^[•●▪◦‣]\s*/, ''), page: l.page };
      block.paras.push(cur);
    } else {
      cur!.text = joinLine(cur!.text, l.text);
    }
    prev = l;
  }
  return blocks;
}

function splitLong(text: string): string[] {
  if (text.length < 420) return [text];
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z*])/);
  const out: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if (buf && buf.length + s.length > 260) { out.push(buf); buf = s; }
    else buf = buf ? buf + ' ' + s : s;
  }
  if (buf) out.push(buf);
  return out;
}

function toStep(p: Para): Step[] {
  const m = p.text.match(ROW_LABEL_RE);
  if (m && /\d|next|set|found|dec|inc|button|turn|short/i.test(m[1])) {
    return [{ id: uid('s'), kind: isRepeat(m[2]) ? 'repeat' : 'row', label: m[1].replace(/\s+/g, ' ').trim(), text: m[2].trim(), page: p.page }];
  }
  return splitLong(p.text).map((t) => ({ id: uid('s'), kind: isRepeat(t) ? 'repeat' : 'instruction', text: t, page: p.page }));
}

function isRepeat(t: string) {
  // "Rep Rows 1-4 3 (4, 5) more times" — but not "*k2, p2; rep from * 3 more times" (a stitch repeat within one row)
  const withoutStitchRepeats = t.replace(/rep(?:eat)?\s+from\s+\*+[^.;]*/gi, '').replace(/\(\s*[^()]*\)\s*\d+\s+times/gi, '');
  return REPEAT_RE.test(withoutStitchRepeats) || /^rep(?:eat)?\s+(?:the\s+)?(?:last\s+|prev(?:ious)?\s+)?(?:\d+\s+)?(?:rows?|rnds?|rounds?)\b/i.test(withoutStitchRepeats);
}

/** Pick the size list: explicit "Sizes:" line, then "To fit" line, then infer from size groups. */
function detectSizes(lines: Line[], info: InfoBlock[]): string[] {
  const all = lines.map((l) => l.text);
  const counts = all.flatMap(groupCounts).filter((n) => n >= 2);
  const freq = new Map<number, number>();
  for (const n of counts) freq.set(n, (freq.get(n) ?? 0) + 1);
  const mode = [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  const candidates: string[] = [];
  for (const t of all) {
    const m = t.match(/^(?:finished\s+)?sizes?\s*(?:\([^)]*\))?\s*[:\-–]?\s*(.+)$/i);
    if (m) candidates.push(m[1]);
  }
  for (const b of info) if (/^siz/i.test(b.title)) candidates.push(...b.lines);
  for (const t of all) {
    const m = t.match(/^to fit(?:\s+(?:bust|chest|head|waist|hip|size|age))?\s*(?:circumference)?\s*[:\-–]?\s*(.+)$/i);
    if (m) candidates.push(m[1]);
  }
  for (const c of candidates) {
    const list = parseSizeList(c.replace(/\s*(?:\(|\[)?\s*(?:shown|sample)[^)\]]*[\)\]]?/i, '').trim());
    if (list && (!mode || list.length === mode)) return list.map((s) => s.replace(/[:.]$/, ''));
  }
  if (mode && (freq.get(mode) ?? 0) >= 2) return Array.from({ length: mode }, (_, i) => `Size ${i + 1}`);
  return ['One size'];
}

export function parsePattern(lines: Line[], fileName: string, pageCount: number): Pattern {
  const body = median(lines.map((l) => l.size));

  // Title = biggest text among the first lines of page 1
  const firstPage = lines.filter((l) => l.page === 1).slice(0, 10);
  let titleIdx = 0;
  firstPage.forEach((l, i) => { if (l.size > firstPage[titleIdx].size) titleIdx = i; });
  const rawTitle = firstPage[titleIdx]?.text?.replace(/\s+/g, ' ') || fileName.replace(/\.pdf$/i, '');
  const title = isAllCaps(rawTitle) ? titleCase(rawTitle) : rawTitle;
  let designer: string | undefined;
  for (const l of lines.slice(0, 25)) {
    const m = l.text.match(/^(?:a\s+)?(?:pattern\s+)?(?:design(?:ed)?\s+)?by[:\s]+(.{2,60})$/i) || l.text.match(/^designer\s*[:\-–]\s*(.+)$/i);
    if (m) { designer = m[1].trim(); break; }
  }

  const startIndex = lines.indexOf(firstPage[titleIdx]) + 1;
  const blocks = toBlocks(lines, body, Math.max(0, startIndex));

  const info: InfoBlock[] = [];
  const addInfo = (title: string, text: string) => {
    const t = titleCase(title);
    const existing = info.find((b) => b.title.toLowerCase() === t.toLowerCase());
    if (existing) existing.lines.push(text);
    else info.push({ title: t, lines: [text] });
  };

  const sections: Section[] = [];
  const hasLevel1Section = blocks.some((b) => b.heading?.level === 1 && !INFO_HEADING_RE.test(b.heading.text));
  let current: Section | null = null;
  let inInfo: string | null = null;

  for (const b of blocks) {
    const h = b.heading;
    if (h) {
      if (INFO_HEADING_RE.test(h.text) && (h.level === 1 || !current || inInfo)) {
        inInfo = h.text;
      } else if (inInfo && h.level === 2 && hasLevel1Section && !SECTION_KEYWORD_RE.test(h.text)) {
        // sub-heading inside an info block (e.g. "Stitch Guide" → "Seed stitch")
        addInfo(inInfo, h.text.replace(/:?$/, ':'));
      } else if (h.level === 1 || !hasLevel1Section || !current) {
        inInfo = null;
        current = { id: uid('sec'), title: isAllCaps(h.text) ? titleCase(h.text) : h.text, steps: [] };
        sections.push(current);
      } else {
        current.steps.push({ id: uid('s'), kind: 'heading', text: isAllCaps(h.text) ? titleCase(h.text) : h.text, page: h.page });
      }
    }
    for (const p of b.paras) {
      if (designer && p.text.includes(designer) && p.text.length < designer.length + 20) continue;
      const kv = p.text.match(INFO_KV_RE);
      if (kv && (!current || inInfo)) { addInfo(kv[1], kv[2]); continue; }
      if (inInfo || (!current && !h)) { addInfo(inInfo ?? 'About', p.text); continue; }
      if (!current) { current = { id: uid('sec'), title: 'Pattern', steps: [] }; sections.push(current); }
      current.steps.push(...toStep(p));
    }
  }

  // drop empty sections; trailing heading-only steps
  const cleaned = sections.filter((s) => s.steps.some((st) => st.kind !== 'heading'));
  const sizes = detectSizes(lines, info);

  return { title, designer, sizes, info, sections: cleaned, pageCount, fileName };
}
