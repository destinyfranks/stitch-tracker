import type { InfoBlock, Line, Pattern, Section, Step } from './types';
import { groupCounts, parseSizeList, sizeListIn } from './sizes';

let idCounter = 0;
export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}_${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** "Row 1 (RS):", "Rnds 3–5:", "Rows 2 and 4:", "Next row (WS):", "Dec rnd:", "Setup row:" */
const ROW_WORD = String.raw`(?:row|rnd|round|rw|r)s?`;
const ROW_NUM = String.raw`\d+[a-z]?(?:\s*(?:[-–—]|to|and|&|,|\/)\s*(?:${ROW_WORD}\.?\s*)?(?:\d+[a-z]?|…|\.\.\.))*`;
const ROW_LABEL_RE = new RegExp(
  String.raw`^((?:(?:set[- ]?up|foundation|next|dec(?:rease)?|inc(?:rease)?|buttonhole|turning|short)\s+)?${ROW_WORD}(?![a-z])\.?(?:\s*${ROW_NUM})?` +
    String.raw`(?:\s+and\s+all\s+(?:even|odd|foll(?:owing)?|ws|rs)(?:[- ]numbered)?\s+(?:rows|rnds|rounds))?(?:\s*\([^)]{1,60}\)){0,2})\s*[:.–—-]\s+(.+)$`,
  'i',
);
/** A row label on its own: "RND45 (45, 45, 46):" */
const ROW_LABEL_ONLY_RE = new RegExp(String.raw`^(${ROW_WORD}\.?\s*${ROW_NUM}(?:\s*\([^)]{1,60}\))?)\s*:$`, 'i');
const ROW_LABEL_WITH_NUM_RE = /^(?:row|rnd|round|rw|r)s?\.?\s*\d/i;

const REPEAT_RE = /\b(?:rep(?:eat)?)\b[^.]*?\b(?:\d+(?:\s*[\(\[][^\)\]]*[\)\]])?|once|twice)\s+(?:more\s+)?times?\b|\brep(?:eat)?\s+(?:the\s+)?(?:last\s+)?(?:\d+\s+)?(?:rows?|rnds?|rounds?|rws?)\s*\d/i;

const INFO_HEADING_RE =
  /^(materials?|supplies|other supplies|you will need|what you(?:'|’)?ll need|yarns?|yarn suggestions?|needles?|recommended needles?|needle sizes?|hooks?|notions|accessories|tools|gauge|tension|sizes?|sizing|size (?:guide|chart)|sizing chart|fit|ease|finished (?:measurements|size|dimensions)|measurements|schematic|abbreviations?|glossary|stitch(?:es)? (?:guide|glossary|patterns?)|special stitches|techniques|skill level|level|difficulty|(?:pattern |designer'?s? |design |construction )?notes?|construction|about(?: this pattern)?|description|introduction|intro|overview|the story|story|design|pattern information|information|before you begin|copyright|yardage|equipment)\b/i;

/** Signs that a block of text is knitting instructions rather than introduction prose. */
const KNIT_SIGNAL_RE =
  /\b(cast on|bind off|pick up and knit|k2tog|ssk|ssp|p2tog|kfb|m1[lrp]?|place (?:a )?marker|pm|join (?:in|to work in) the (?:rnd|round)|rep(?:eat)? (?:rows?|rnds?|rounds?|from|the last)|work (?:even|in|as|rows?|rnds?|\d)|knit (?:\d|every|all|across|to (?:end|the|last|marker)|until|one|1)|purl (?:\d|every|all|across|to (?:end|the|last|marker)|until)|(?:^|\s)[kp]\d+(?:[,;.\s]|$))/i;

const INFO_KV_RE =
  /^(sizes?|finished (?:measurements|size|bust|chest|circumference|length|dimensions)|to fit(?: bust| chest| head| size)?|yarns?|yarn weight|fiber|needles?|recommended needles?|needle sizes?|hooks?|notions|accessories|tools|gauge|tension|materials|other materials|other supplies|supplies|yardage|skill level|difficulty|recommended ease|ease)\s*(?:\([^)]*\))?\s*[:\-–]\s*(.+)$/i;

const SECTION_KEYWORD_RE =
  /^(?:the\s+)?(neckline|button ?band|fluffy part|fluff|panels?|left panel|right panel|back panel|back|front|left front|right front|sleeves?|body|yoke|finishing|cuffs?|legs?|heel(?: flap| turn)?|gusset|foot|toe|brim|crown|collar|neck(?:band| edging)?|edging|border|hood|pockets?|button ?bands?|assembly|blocking|ribbing|instructions|pattern|directions|construction|skirt|bodice|shoulders?|front bands?|i-cord|straps?|hem|mitts?|thumbs?|hand|panel|left|right|cast on|bind off|shape|shaping|divide|join|sole|instep|ears?|tail|pom ?pom|tassels?|fringe)\b/i;

function displayTitle(t: string) {
  return isAllCaps(t) && !/\//.test(t) ? titleCase(t) : t;
}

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

function headingLevel(l: Line, body: number, bodyFont?: string): Level {
  const t = l.text.replace(/:$/, '').trim();
  if (l.text.includes('\t')) return 0; // table row
  if (/^\(?(?:in\s+)?(?:cm|inch(?:es)?|in)(?:\s*\/\s*(?:cm|inch(?:es)?|in))?\)?$/i.test(t)) return 0; // "in cm/inch" caption
  if (t.length > 48 || t.split(/\s+/).length > 7) return 0;
  // a bold "XS / S / M" or "3XL / 4XL / 5XL" heads a block for those sizes only
  const slashSizes = t.split(/\s*\/\s*/);
  if (slashSizes.length >= 2 && slashSizes.every((x) => SIZE_TOKEN_RE.test(x)) && (l.bold || l.gapBefore > l.size * 1.6)) return 2;
  if (/[.,;]$/.test(l.text) || /^\d/.test(t) || ROW_LABEL_WITH_NUM_RE.test(t)) return 0;
  if (/:\s*\S/.test(l.text)) return 0; // "Yarn: Something" – a key/value line, not a heading
  if (!/[A-Za-z]{2}/.test(t)) return 0;
  if (/,/.test(t) || groupCounts(t).length) return 0;
  const asSizes = parseSizeList(t); // "XS (S) M (L) XL" is a size list, not a heading
  if (asSizes && asSizes.length >= 3 && asSizes.every((x) => x.length <= 4 && !/\s/.test(x))) return 0;
  const big = l.size >= body * 1.25;
  const caps = isAllCaps(t);
  if (big || (caps && l.size >= body * 1.05)) return 1;
  if (caps || l.bold || l.size >= body * 1.08) return 2;
  // same size, but set in a different typeface than the body text (common in designer PDFs)
  const words = t.split(/\s+/).length;
  if (bodyFont && l.font && l.font !== bodyFont && words <= 5 && /^[A-Z]/.test(t) && !/\d/.test(t) && l.gapBefore > l.size * 1.6) return 2;
  // a known heading word standing alone: "Gauge", "Materials", "Abbreviations"
  if (words <= 3 && (INFO_HEADING_RE.test(t) || SECTION_KEYWORD_RE.test(t)) && /^[A-Z]/.test(t) && !/\d/.test(t) && t.length <= 30 && headingWordsOnly(t)) return 2;
  // plain-text heading on its own line like "Sleeves" or "Finishing:"
  if (SECTION_KEYWORD_RE.test(t) && t.split(/\s+/).length <= 4 && l.gapBefore > l.size * 1.3) return 2;
  return 0;
}

/** The whole line is the keyword (plus a few words), not a sentence that starts with one: "Yarn" yes, "Yarn is held double" no. */
function headingWordsOnly(t: string) {
  const m = t.match(INFO_HEADING_RE) ?? t.match(SECTION_KEYWORD_RE);
  if (!m) return false;
  const rest = t.slice(m[0].length).trim();
  return rest === '' || /^(\(.*\)|&\s*\w+|and\s+\w+|\w+)$/i.test(rest);
}

interface Para { text: string; page: number }
interface Block { heading?: { text: string; level: Level; page: number }; paras: Para[] }

function joinLine(prev: string, next: string) {
  if (/[A-Za-z]-$/.test(prev) && /^[a-z]/.test(next)) return prev + next;
  return prev + ' ' + next;
}

const colWidthCache = new WeakMap<Line, number>();
/** Is this line much narrower than the widest line starting at the same x on its page? */
function lineIsShort(l: Line, lines: Line[]) {
  if (l.x0 === undefined || l.x1 === undefined || l.text.includes('\t')) return false;
  let w = colWidthCache.get(l);
  if (w === undefined) {
    w = 0;
    for (const o of lines) if (o.page === l.page && o.x0 !== undefined && o.x1 !== undefined && Math.abs(o.x0 - l.x0) < 4 && !o.text.includes('\t')) w = Math.max(w, o.x1 - o.x0);
    colWidthCache.set(l, w);
  }
  // ignore pages/columns that are themselves narrow (captions, tables)
  return w > 200 && l.x1 - l.x0 < w * 0.6 && !/[-,]$|\b(?:and|or|of|the|a|to|with|in)$/i.test(l.text);
}

/** "★ START OF THE CARDIGAN ★" → "START OF THE CARDIGAN", "Finishing:" → "Finishing" */
function cleanHeading(t: string) {
  return t.replace(/[★☆✶✷✸✹✺✿❀•◆◇■□~*_]+/g, ' ').replace(/\s+/g, ' ').replace(/:$/, '').trim();
}

/** Group lines into heading-delimited blocks of paragraphs. */
function toBlocks(lines: Line[], body: number, startIndex: number, bodyFont?: string): Block[] {
  const blocks: Block[] = [{ paras: [] }];
  const maxLen = new Map<number, number>();
  for (const l of lines) maxLen.set(l.page, Math.max(maxLen.get(l.page) ?? 0, l.text.length));

  let cur: Para | null = null;
  let prev: Line | null = null;
  for (let i = startIndex; i < lines.length; i++) {
    const l = lines[i];
    const lvl = headingLevel(l, body, bodyFont);
    if (lvl) {
      blocks.push({ heading: { text: cleanHeading(l.text), level: lvl, page: l.page }, paras: [] });
      cur = null;
      prev = l;
      continue;
    }
    const block = blocks[blocks.length - 1];
    // A line that stops well short of its column's width ends a paragraph (or is a list item).
    // under "Materials"/"Notions" each line is a list item unless it obviously continues the last one
    const listBlock = /material|notion|suppl|you will need|tools|equipment|accessor/i.test(blocks[blocks.length - 1].heading?.text ?? '');
    const listItem = listBlock && prev && /^[A-Z0-9]/.test(l.text) && !/[,&/]$|\b(?:and|or|of|with)$/i.test(prev.text);
    const afterLeadIn = prev && /:$/.test(prev.text) && !ROW_LABEL_ONLY_RE.test(prev.text) && /^[A-Z]/.test(l.text);
    const continues = !listItem && !afterLeadIn && prev && !/[.!?:)]$/.test(prev.text) && /^[a-z0-9(]/.test(l.text) && l.gapBefore < l.size * 1.6 && !ROW_LABEL_RE.test(l.text);
    const prevShort = prev && !continues && (lineIsShort(prev, lines) || (prev.text.length < (maxLen.get(prev.page) ?? 80) * 0.7 && /[.:!)\]]$/.test(prev.text)));
    const newPara =
      !cur ||
      l.gapBefore > l.size * 1.6 ||
      (prev && prev.page !== l.page && /[.:]$/.test(prev.text)) ||
      ROW_LABEL_RE.test(l.text) ||
      listItem ||
      afterLeadIn ||
      l.text.includes('\t') ||
      (prev && prev.text.includes('\t')) ||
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
  if (/^!\s.*!$/.test(p.text.trim()) || /^(?:note|tip|important)\s*:/i.test(p.text)) {
    return [{ id: uid('s'), kind: 'note', text: p.text.trim().replace(/^!\s*|\s*!$/g, ''), page: p.page }];
  }
  const part = p.text.match(/^([A-Z][A-Za-z ]{2,40}?):\s+(.+)$/);
  if (part && part[1].split(/\s+/).length <= 5 && SECTION_KEYWORD_RE.test(part[1]) && !ROW_LABEL_RE.test(p.text)) {
    return [{ id: uid('s'), kind: 'heading', text: part[1], page: p.page }, ...toStep({ text: part[2].replace(/^./, (c) => c.toUpperCase()), page: p.page })];
  }
  if (/^(?:needles?|yarn|hook|notions)\s*:/i.test(p.text)) return [{ id: uid('s'), kind: 'note', text: p.text, page: p.page }];
  const only = p.text.trim().match(ROW_LABEL_ONLY_RE);
  if (only) return [{ id: uid('s'), kind: 'row', label: only[1].replace(/\s+/g, ' '), text: '', page: p.page }];
  const m = p.text.match(ROW_LABEL_RE);
  if (m && /\d|next|set|found|dec|inc|button|turn|short|…/i.test(m[1])) {
    return [{ id: uid('s'), kind: isRepeat(m[2]) ? 'repeat' : 'row', label: m[1].replace(/\s+/g, ' ').trim(), text: m[2].trim(), page: p.page }];
  }
  return splitLong(p.text).map((t) => ({ id: uid('s'), kind: isNarration(t) ? 'text' : isRepeat(t) ? 'repeat' : 'instruction', text: t, page: p.page }));
}

/**
 * Guidance rather than something to do: lead-ins ("Time to decrease to shape the neckline:"),
 * signposts ("End of the decreasing.", "Time to split your knit.") and checks
 * ("You should now be left with 54 sts."). Shown as text, not as a checklist step.
 */
export function isNarration(t: string) {
  const s = t.trim();
  if (/:$/.test(s) && s.length < 160) return true;
  if (/^\(.*\)$/.test(s)) return true; // "(So 3 knits and 3 purls on each side) (see image)"
  if (/^(?:time to|end of|now (?:it'?s|we|you)|let'?s|this (?:part|section) |you should (?:now )?(?:be left with|have)|at this point|from here)/i.test(s)) return true;
  return false;
}

function isRepeat(t: string) {
  // "Rep Rows 1-4 3 (4, 5) more times" — but not "*k2, p2; rep from * 3 more times" (a stitch repeat within one row)
  const withoutStitchRepeats = t.replace(/rep(?:eat)?\s+from\s+\*+[^.;]*/gi, '').replace(/\(\s*[^()]*\)\s*\d+\s+times/gi, '');
  return REPEAT_RE.test(withoutStitchRepeats) || /^rep(?:eat)?\s+(?:the\s+)?(?:last\s+|prev(?:ious)?\s+)?(?:\d+\s+)?(?:rows?|rnds?|rounds?|rws?)\s*\d/i.test(withoutStitchRepeats);
}

/** "k2tog = knit two together  RND = round" — an abbreviation list, not an instruction. */
const isGlossary = (t: string) => (t.match(/\s[=–—]\s/g)?.length ?? 0) >= 1 && !/[.!?]\s+[A-Z]/.test(t) && t.length < 200;

const STARTS_INSTRUCTION_RE =
  /^(?:cast on|co\b|with (?:mc|cc|smaller|larger|\d|the (?:smaller|larger|main|right|wrong))|using \d|work\b|knit\b|purl\b|pick up|join\b|place\b|pm\b|bind off|bo\b|change to|continue|cont\b|turn\b|rep(?:eat)?\b|next\b|sl(?:ip)?\b|[kp]\d)/i;

function isInstruction(st: Step) {
  if (st.kind === 'row' || st.kind === 'repeat') return true;
  if (isGlossary(st.text)) return false;
  return KNIT_SIGNAL_RE.test(st.text) || STARTS_INSTRUCTION_RE.test(st.text);
}

/** A short title-like line that ended up as a step (e.g. a heading the layout didn't mark). */
function looksLikeHeading(t: string) {
  const s = t.replace(/:$/, '').trim();
  return s.length <= 40 && s.split(/\s+/).length <= 5 && /^[A-Z]/.test(s) && !/[.,;!?\d]/.test(s) && !/\t/.test(s);
}

/**
 * Walk the pattern in reading order. Everything before the first real knitting
 * instruction is introduction, and anything under an info heading (Gauge, Yarn,
 * Abbreviations…) is too, wherever it appears. The rest is the checklist.
 */
function splitIntroduction(sections: Section[], addInfo: (title: string, text: string) => void): Section[] {
  let started = false; // seen the first instruction
  const out: Section[] = [];
  const startsWork = (title: string) => /\bstart of\b|let'?s (?:start|begin)|^(?:the\s+)?(?:instructions|pattern|directions)$/i.test(title) ||
    (SECTION_KEYWORD_RE.test(title) && !INFO_HEADING_RE.test(title));
  for (const sec of sections) {
    if (!started && startsWork(sec.title)) started = true;
    // info: title of the intro block we're filling; strict = it's a real info heading (stays info even if it looks like knitting)
    let info: { title: string; strict: boolean } | null = INFO_HEADING_RE.test(sec.title) && headingWordsOnly(sec.title)
      ? { title: sec.title, strict: true }
      : started ? null : { title: sec.title === 'Pattern' ? 'About' : sec.title, strict: false };
    let pendingHeading: Step | null = null;
    const keep: Step[] = [];
    for (const st of sec.steps) {
      const heading = st.kind === 'heading' || (st.kind === 'instruction' && looksLikeHeading(st.text));
      if (heading) {
        const title = st.text.replace(/:$/, '').trim();
        if (INFO_HEADING_RE.test(title) && headingWordsOnly(title) && !(started && SECTION_KEYWORD_RE.test(title))) { info = { title, strict: true }; pendingHeading = null; continue; }
        if (!started && startsWork(title)) { started = true; info = null; keep.push({ ...st, kind: 'heading', text: title }); continue; }
        if (started) { info = null; keep.push({ ...st, kind: 'heading', text: title }); continue; }
        info = { title, strict: false };
        pendingHeading = { ...st, kind: 'heading', text: title };
        continue;
      }
      if (info && (info.strict || !isInstruction(st))) {
        addInfo(info.title, (st.label ? `${st.label}: ` : '') + st.text);
        continue;
      }
      if (!started) {
        started = true;
        // the heading right before the first instruction ("Body") titles the work, not the intro
        if (pendingHeading && pendingHeading.text !== sec.title) keep.push(pendingHeading);
      }
      info = null;
      pendingHeading = null;
      keep.push(st);
    }
    if (keep.some((st) => st.kind !== 'heading')) {
      // a section whose first step is a heading: use it as the section title if the section was a catch-all
      if (keep[0].kind === 'heading' && (sec.title === 'Pattern' || INFO_HEADING_RE.test(sec.title) || !sections.slice(0, sections.indexOf(sec)).length)) {
        out.push({ ...sec, title: keep[0].text, steps: keep.slice(1) });
      } else out.push({ ...sec, steps: keep });
    }
  }
  return out;
}

const SIZE_TOKEN_RE = /^(?:\d?X{0,4}[SML]|X{1,4}L|\d+XL|XXS|One|OS)$/i;
const HEADER_LABEL_RE = /^(?:measurements?|finished|sizes?|size|in|cm|inch(?:es)?|cm\/inch|cm\/in|\(?in\s+cm\s*\/\s*inch\)?|:)$/i;

/** "Measurements XS S M L XL" / "Size\tXS\tS\tM" → ["XS","S","M","L","XL"] */
export function sizeHeader(text: string): string[] | null {
  const tokens = text.replace(/\t/g, ' ').split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < tokens.length && HEADER_LABEL_RE.test(tokens[i])) i++;
  const rest = tokens.slice(i);
  if (rest.length < 2 || rest.length > 12) return null;
  if (!rest.every((t) => SIZE_TOKEN_RE.test(t))) return null;
  return rest.map((t) => t.toUpperCase());
}

/** Split a measurement row into label + values: "Bust circ. 92 / 37 100 / 40" or tab-separated cells. */
function tableRow(line: string): { label: string; values: string[] } | null {
  if (line.includes('\t')) {
    const cells = line.split('\t').map((c) => c.trim());
    return { label: cells[0], values: cells.slice(1).filter(Boolean) };
  }
  const m = line.match(/^([A-Za-z][A-Za-z .'’()\/-]{1,30}?)\s+(?=\d)(.+)$/);
  if (!m) return null;
  const VALUE = /\d[\d.,]*(?:\s*(?:cm|in|"|”))?(?:\s*[-–]\s*\d[\d.,]*(?:\s*(?:cm|in|"|”))?)?(?:\s*\/\s*\d[\d.,]*(?:\s*(?:cm|in|"|”))?(?:\s*[-–]\s*\d[\d.,]*(?:\s*(?:cm|in|"|”))?)?)?/g;
  const values = m[2].match(VALUE) ?? [];
  if (values.length < 2 || m[2].replace(VALUE, '').trim() !== '') return null;
  return { label: m[1].trim(), values: values.map((v) => v.trim()) };
}

/**
 * Tidy measurement tables in the intro: drop size-header rows and unit captions,
 * turn rows into one cell per size, and join rows split across two tables
 * (e.g. XS–XL on one table and XXL–5XL on the next).
 */
function normalizeTables(info: InfoBlock[], sizes: string[]) {
  const n = sizes.length;
  const upper = sizes.map((x) => x.toUpperCase());
  const byLabel = new Map<string, { block: number; index: number; label: string; values: string[] }[]>();
  const outs: string[][] = info.map(() => []);
  info.forEach((b, bi) => {
    const out = outs[bi];
    for (const l of b.lines) {
      const header = sizeHeader(l);
      if (header && header.every((x) => upper.includes(x))) continue;
      if (l.includes('\t') && l.split('\t').map((c) => c.trim()).filter(Boolean).slice(-n).join('|') === sizes.join('|')) continue;
      if (/^(?:measurements?\s*(?:in)?|\(?(?:in\s+)?(?:cm|inch(?:es)?|in)(?:\s*\/\s*(?:cm|inch(?:es)?|in))?\)?)$/i.test(l.trim())) continue;
      const row = n >= 2 ? tableRow(l) : null;
      if (row && row.values.length <= n) {
        const key = row.label.toLowerCase().replace(/[^a-z]/g, '');
        const list = byLabel.get(key) ?? [];
        list.push({ block: bi, index: out.length, label: row.label, values: row.values });
        byLabel.set(key, list);
        out.push(row.values.length === n ? [row.label, ...row.values].join('\t') : l);
        continue;
      }
      out.push(l);
    }
  });
  // join rows split over two tables (possibly under different headings)
  const drop = new Set<string>();
  for (const parts of byLabel.values()) {
    if (parts.length < 2) continue;
    if (parts.reduce((a, p) => a + p.values.length, 0) !== n) continue;
    const [first, ...rest] = parts;
    outs[first.block][first.index] = [first.label, ...parts.flatMap((p) => p.values)].join('\t');
    rest.forEach((p) => drop.add(`${p.block}:${p.index}`));
  }
  info.forEach((b, bi) => { b.lines = outs[bi].filter((_, i) => !drop.has(`${bi}:${i}`)); });
}

/**
 * Headings like "XS / S / M" start a block of steps that only apply to those sizes;
 * the block ends at the next heading.
 */
function markSizeBlocks(sections: Section[], sizes: string[]) {
  if (sizes.length < 2) return;
  for (const sec of sections) {
    let only: string[] | undefined;
    for (const st of sec.steps) {
      if (st.kind === 'heading') {
        only = sizeListIn(st.text, sizes) ?? undefined;
        if (only) st.onlyFor = only;
        continue;
      }
      if (only) st.onlyFor = only;
    }
  }
}

/** Pick the size list: explicit "Sizes:" line, then "To fit" line, then infer from size groups. */
function detectSizes(lines: Line[], info: InfoBlock[], paragraphs: string[]): string[] {
  const all = lines.map((l) => l.text);
  // count size groups per paragraph: lists like the yarn amounts often wrap over several lines
  const counts = paragraphs.flatMap(groupCounts).filter((n) => n >= 2);
  const freq = new Map<number, number>();
  for (const n of counts) freq.set(n, (freq.get(n) ?? 0) + 1);
  const mode = [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  const candidates: string[] = [];
  for (const t of all) {
    const m = t.match(/^(?:finished\s+)?sizes?\s*(?:\([^)]*\))?\s*[:\-–]?\s*(.+)$/i);
    if (m) candidates.push(m[1]);
  }
  for (const b of info) if (/^siz/i.test(b.title)) candidates.push(...b.lines);
  // table header row: "Size\tXS\tS\tM…" or just "\tXS\tS\tM…"
  for (const t of all) {
    if (!t.includes('\t')) continue;
    const cells = t.split('\t').map((c) => c.trim());
    if (cells[0] && !/^(sizes?|to fit)?:?$/i.test(cells[0])) continue;
    const rest = cells.slice(1).filter(Boolean);
    // with a "Size" label any short names will do; without one they must look like sizes (not "14 14 36")
    if (rest.length >= 2 && rest.every((c) => c.length <= 10) && (cells[0] || rest.every((c) => SIZE_TOKEN_RE.test(c)))) candidates.push(rest.join('\t'));
  }
  for (const t of all) {
    const m = t.match(/^to fit(?:\s+(?:bust|chest|head|waist|hip|size|age))?\s*(?:circumference)?\s*[:\-–]?\s*(.+)$/i);
    if (m) candidates.push(m[1]);
  }
  // a list is plausible if some size group in the text has that many values
  const plausible = (n: number) => !mode || n === mode || (freq.get(n) ?? 0) >= 2;
  for (const c of candidates) {
    const list = parseSizeList(c.replace(/\s*(?:\(|\[)?\s*(?:shown|sample)[^)\]]*[\)\]]?/i, '').trim());
    if (list && plausible(list.length)) return list.map((s) => s.replace(/[:.]$/, ''));
  }
  // measurement-table headers, possibly split over two tables ("XS S M L XL" … "XXL 3XL 4XL 5XL")
  const headers = all.map(sizeHeader).filter((h): h is string[] => !!h);
  const union: string[] = [];
  for (const h of headers) for (const x of h) if (!union.includes(x)) union.push(x);
  if (union.length >= 2 && plausible(union.length)) return union;
  const single = headers.find((h) => plausible(h.length));
  if (single) return single;
  if (mode && (freq.get(mode) ?? 0) >= 2) return Array.from({ length: mode }, (_, i) => `Size ${i + 1}`);
  return ['One size'];
}

export function parsePattern(lines: Line[], fileName: string, pageCount: number): Pattern {
  const body = median(lines.map((l) => l.size));
  const fontChars = new Map<string, number>();
  for (const l of lines) if (l.font) fontChars.set(l.font, (fontChars.get(l.font) ?? 0) + l.text.length);
  const bodyFont = [...fontChars.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  // Title = biggest text among the first lines of page 1
  const firstTextPage = lines[0]?.page ?? 1;
  const firstPage = lines.filter((l) => l.page === firstTextPage).slice(0, 10);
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
  const blocks = toBlocks(lines, body, Math.max(0, startIndex), bodyFont);
  // Two heading styles at the same size: ALL CAPS for the main parts ("THE BODY") and
  // normal case for sub-parts ("Left panel", "XS / S / M") — the caps ones are sections.
  const lvl2 = blocks.map((b) => b.heading).filter((h): h is NonNullable<typeof h> => !!h && h.level === 2);
  const capsHeads = lvl2.filter((h) => isAllCaps(h.text) && !/\//.test(h.text) && !INFO_HEADING_RE.test(h.text));
  if (capsHeads.length >= 2 && lvl2.length > capsHeads.length && !blocks.some((b) => b.heading?.level === 1)) {
    for (const h of capsHeads) h.level = 1;
  }
  // drop empty/garbage paragraphs (stray symbols, image placeholders)
  for (const b of blocks) b.paras = b.paras.filter((p) => /[A-Za-z0-9]/.test(p.text));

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
        current = { id: uid('sec'), title: displayTitle(h.text), steps: [] };
        sections.push(current);
      } else {
        current.steps.push({ id: uid('s'), kind: 'heading', text: displayTitle(h.text), page: h.page });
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
  const sizes = detectSizes(lines, info, blocks.flatMap((b) => b.paras.map((p) => p.text)).concat(blocks.flatMap((b) => (b.heading ? [b.heading.text] : []))));


  const work = splitIntroduction(cleaned, addInfo);
  markSizeBlocks(work, sizes);

  normalizeTables(info, sizes);

  return { title, designer, sizes, info: info.filter((b) => b.lines.length), sections: work, pageCount, fileName };
}
