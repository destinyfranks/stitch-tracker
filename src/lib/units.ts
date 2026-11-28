/**
 * Centimeters / Inches. Patterns usually give both systems side by side:
 *   "92 / 37" (table, cm first)   "700g (24.7 oz)"   "8mm / US 11"   "45 cm / 17¾ in"
 * We keep only the side the knitter chose. Text may contain the private-use
 * markers  …  around size values (see SizeText); the patterns
 * below tolerate them so highlighting survives.
 */
export type Units = 'metric' | 'imperial';
export type PairOrder = 'metric-first' | 'imperial-first';

const M = '[\\uE000\\uE001]*'; // optional size-value markers
const NUM = `${M}\\d[\\d.,]*(?:\\s?\\d\\/\\d|[½¼¾⅛⅜⅝⅞])?${M}`;
const METRIC_U = '(?:cm|mm|m|g|kg|grams?|metres?|meters?)';
const IMPERIAL_U = '(?:in|inch(?:es)?|"|”|yds?|yards?|oz|ounces?|ft)';
const MQ = `${NUM}\\s?${M}${METRIC_U}(?![A-Za-z])${M}`;
const IQ = `(?:${NUM}\\s?${M}${IMPERIAL_U}(?![A-Za-z])${M}|US\\s?${M}[A-Z]?\\/?\\d[\\d.,/]*${M})`;

// "700g (24.7 oz)" / "4 in (10 cm)"
const PAREN_MI = new RegExp(`(${MQ})\\s*\\((${IQ})\\)`, 'g');
const PAREN_IM = new RegExp(`(${IQ})\\s*\\((${MQ})\\)`, 'g');
// lists: "80cm & 50cm / 31.5” & 19.7”"
const LIST = (q: string) => `${q}(?:\\s*(?:&|and|,)\\s*${q})+`;
const LIST_MI = new RegExp(`(${LIST(MQ)})\\s*\\/\\s*(${LIST(IQ)})`, 'g');
const LIST_IM = new RegExp(`(${LIST(IQ)})\\s*\\/\\s*(${LIST(MQ)})`, 'g');
// "45 cm / 17¾ in", "8mm / US 11", "17¾" / 45 cm"
const SLASH_MI = new RegExp(`(${MQ})\\s*\\/\\s*(${IQ})`, 'g');
const SLASH_IM = new RegExp(`(${IQ})\\s*\\/\\s*(${MQ})`, 'g');
// a bare table cell "92 / 37" or "48 - 36 / 19 - 14"
const BARE = /^(\s*[\d.,½¼¾]+(?:\s*[-–]\s*[\d.,½¼¾]+)?\s*)\/(\s*[\d.,½¼¾]+(?:\s*[-–]\s*[\d.,½¼¾]+)?\s*)$/;

export function applyUnits(text: string, units: Units, opts: { bare?: boolean; order?: PairOrder } = {}): string {
  const metric = units === 'metric';
  // Keep highlighting: a pair may hold a whole size value, or just its start or end.
  const keep = (whole: string, chosen: string) => {
    const o = (whole.match(//g) ?? []).length;
    const c = (whole.match(//g) ?? []).length;
    if (!o && !c) return chosen;
    const clean = chosen.replace(/[]/g, '');
    if (o > c) return '' + clean;
    if (c > o) return clean + '';
    return '' + clean + '';
  };
  let t = text
    .replace(LIST_MI, (w, m, i) => keep(w, metric ? m : i))
    .replace(LIST_IM, (w, i, m) => keep(w, metric ? m : i))
    .replace(PAREN_MI, (w, m, i) => keep(w, metric ? m : i))
    .replace(PAREN_IM, (w, i, m) => keep(w, metric ? m : i))
    .replace(SLASH_MI, (w, m, i) => keep(w, metric ? m : i))
    .replace(SLASH_IM, (w, i, m) => keep(w, metric ? m : i));
  if (opts.bare) {
    const b = t.match(BARE);
    if (b) {
      const first = (opts.order ?? 'metric-first') === 'metric-first' ? metric : !metric;
      t = (first ? b[1] : b[2]).trim();
    }
  }
  return t;
}

const HAS_METRIC = /\d\s?(?:cm|mm)\b|\d\s?m\b|\d\s?g\b/;
const HAS_IMPERIAL = /\d\s?(?:in|inch(?:es)?|yds?|oz)\b|\d\s?["”]|\bUS\s?\d/;

/** Does the pattern give measurements in both systems? (Only then is the switch useful.) */
export function hasBothSystems(texts: string[]) {
  const all = texts.join('\n');
  return (HAS_METRIC.test(all) && HAS_IMPERIAL.test(all)) || /cm\s*\/\s*inch|inch(?:es)?\s*\/\s*cm/i.test(all);
}

/** Which system comes first in bare "92 / 37" pairs, from captions like "(in cm / inch)". */
export function pairOrder(texts: string[]): PairOrder {
  const all = texts.join('\n');
  if (/\b(?:in(?:ch(?:es)?)?|")\s*\/\s*cm\b/i.test(all)) return 'imperial-first';
  return 'metric-first';
}

/**
 * Some patterns repeat a line once per system:
 *   "10cm x 10cm = 12 stitches x 16 rows on 8mm needles."
 *   "4” x 4” = 12 stitches x 16 rows on US 11 needles."
 * Keep only the chosen one when two neighbouring lines are each in a single system.
 */
export function pickUnitLines(lines: string[], units: Units): string[] {
  const sys = (l: string) => {
    const m = HAS_METRIC.test(l);
    const i = HAS_IMPERIAL.test(l);
    return m && !i ? 'm' : i && !m ? 'i' : '';
  };
  const drop = new Set<number>();
  for (let k = 0; k + 1 < lines.length; k++) {
    const a = sys(lines[k]);
    const b = sys(lines[k + 1]);
    if (a && b && a !== b) {
      const unwanted = units === 'metric' ? 'i' : 'm';
      drop.add(a === unwanted ? k : k + 1);
      k++;
    }
  }
  return lines.filter((_, k) => !drop.has(k));
}
