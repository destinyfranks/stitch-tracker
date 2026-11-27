import type { InfoBlock } from './types';

/** Standard knitting abbreviations (Craft Yarn Council style). Keys are lowercase. */
export const STANDARD: Record<string, string> = {
  'k2tog': 'knit 2 together (right-leaning decrease)',
  'k3tog': 'knit 3 together',
  'p2tog': 'purl 2 together',
  'p3tog': 'purl 3 together',
  'ssk': 'slip, slip, knit (left-leaning decrease)',
  'ssp': 'slip, slip, purl',
  'sssk': 'slip 3, knit those 3 together',
  'sk2p': 'slip 1, k2tog, pass slipped st over (double decrease)',
  's2kp': 'slip 2 together, k1, pass slipped sts over (centered double decrease)',
  'cdd': 'centered double decrease',
  'psso': 'pass slipped stitch over',
  'yo': 'yarn over',
  'm1': 'make 1 (increase)',
  'm1l': 'make 1 left (left-leaning increase)',
  'm1r': 'make 1 right (right-leaning increase)',
  'm1p': 'make 1 purlwise',
  'kfb': 'knit into front and back of the same stitch (increase)',
  'pfb': 'purl into front and back of the same stitch',
  'tbl': 'through the back loop',
  'sl': 'slip',
  'sl1': 'slip 1 stitch',
  'wyif': 'with yarn in front',
  'wyib': 'with yarn in back',
  'pm': 'place marker',
  'sm': 'slip marker',
  'rm': 'remove marker',
  'bor': 'beginning of round',
  'co': 'cast on',
  'bo': 'bind off',
  'rs': 'right side',
  'ws': 'wrong side',
  'rnd': 'round',
  'rnds': 'rounds',
  'st': 'stitch',
  'sts': 'stitches',
  'dpn': 'double-pointed needle',
  'dpns': 'double-pointed needles',
  'w&t': 'wrap and turn (short rows)',
  'gs': 'German short row',
  'pu': 'pick up',
  'puk': 'pick up and knit',
  'rep': 'repeat',
  'beg': 'beginning',
  'rem': 'remaining',
  'foll': 'following',
  'inc': 'increase',
  'dec': 'decrease',
  'approx': 'approximately',
  'cn': 'cable needle',
  'est': 'established',
  'patt': 'pattern',
  'tog': 'together',
  'mc': 'main color',
  'cc': 'contrast color',
  'lh': 'left hand',
  'rh': 'right hand',
};

/** Merge in the pattern's own abbreviation list ("ssk – slip slip knit; pm = place marker"). */
export function buildGlossary(info: InfoBlock[]): Record<string, string> {
  const g = { ...STANDARD };
  for (const b of info) {
    if (!/abbrev|glossary|stitch guide/i.test(b.title)) continue;
    for (const part of b.lines.join('; ').split(/\s*;\s*|\n/)) {
      const m = part.match(/^([A-Za-z0-9&/]{1,10})\s*(?:[–—=:]|-\s)\s*(.{3,80})$/);
      if (m) g[m[1].toLowerCase()] = m[2].trim();
    }
  }
  return g;
}
