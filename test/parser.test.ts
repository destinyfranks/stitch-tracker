import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { appliesToSize, parseSizeList, resolveForSize, segment } from '../src/lib/sizes';
import { repeatTarget } from '../src/lib/progress';
import { loadPatternFromBytes } from './node-loader';

const load = async (f: string) => loadPatternFromBytes(new Uint8Array(await readFile(`test/fixtures/${f}`)), f);

describe('size groups', () => {
  it('resolves parentheses and brackets per size', () => {
    expect(resolveForSize('Cast on 80 (88, 96, 104) sts.', 4, 2)).toBe('Cast on 96 sts.');
    expect(resolveForSize('Cast on 80 [88, 96, 104] sts.', 4, 0)).toBe('Cast on 80 sts.');
    expect(resolveForSize('Work 2 (2½, 3)" / 5 (6.5, 7.5) cm', 3, 1)).toBe('Work 2½" / 6.5 cm');
  });
  it('ignores groups with the wrong count and non-size parentheses', () => {
    const segs = segment('Row 1 (RS): k2 (see chart), p4 (6, 8) sts', 3);
    expect(segs.filter((s) => s.kind === 'size')).toHaveLength(1);
    expect(resolveForSize('US 7 (4.5 mm) needles', 3, 2)).toBe('US 7 (4.5 mm) needles');
  });
  it('knows when a step is not for this size', () => {
    const sizes = ['XS', 'S', 'M', 'L', 'XL', '2XL'];
    expect(appliesToSize('For sizes XL and 2XL only: work Rnd 1 once more.', sizes, 1)).toBe(false);
    expect(appliesToSize('For sizes XL and 2XL only: work Rnd 1 once more.', sizes, 5)).toBe(true);
    expect(appliesToSize('Rep 0 (0, -, -, 2, 3) times', sizes, 2)).toBe(false);
  });
  it('parses size lists', () => {
    expect(parseSizeList('XS (S, M, L, XL)')).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    expect(parseSizeList('S, M, L')).toEqual(['S', 'M', 'L']);
    expect(parseSizeList('18 [20, 22] in')).toEqual(['18 in', '20 in', '22 in']);
    expect(parseSizeList('Child (Adult)')).toEqual(['Child', 'Adult']);
  });
  it('computes repeat targets', () => {
    expect(repeatTarget('Rep Rnds 1-2 23 more times.')).toBe(23);
    expect(repeatTarget('work Rnd 1 once more.')).toBe(1);
    expect(repeatTarget('Repeat until piece measures 5".')).toBeUndefined();
  });
});

describe('PDF parsing', () => {
  it('parses a sweater pattern', async () => {
    const p = await load('meadow-raglan.pdf');
    expect(p.title).toBe('Meadow Raglan Pullover');
    expect(p.designer).toBe('Willow Lane Knits');
    expect(p.sizes).toEqual(['XS', 'S', 'M', 'L', 'XL', '2XL']);
    expect(p.sections.map((s) => s.title)).toEqual(['Yoke', 'Body', 'Sleeves (make 2)', 'Finishing']);
    expect(p.info.map((i) => i.title)).toContain('Gauge');
    const yoke = p.sections[0].steps;
    expect(yoke.find((s) => s.label === 'Rnds 1-8')?.kind).toBe('row');
    expect(yoke.find((s) => s.label === 'Rnd 1 (inc)')?.kind).toBe('row');
    expect(yoke.find((s) => s.text.startsWith('Rep Rnds 1-2'))?.kind).toBe('repeat');
    expect(yoke.filter((s) => s.kind === 'heading').map((s) => s.text)).toEqual(['Raglan increases', 'Divide for body and sleeves']);
    const all = p.sections.flatMap((s) => s.steps).map((s) => s.text).join(' ');
    expect(all).not.toMatch(/copyright/i);
  });

  it('parses a hat pattern with brackets and caps headings', async () => {
    const p = await load('riverstone-beanie.pdf');
    expect(p.title).toBe('Riverstone Beanie');
    expect(p.sizes).toEqual(['18 in', '20 in', '22 in', '24 in']);
    expect(p.sections.map((s) => s.title)).toEqual(['Brim', 'Crown']);
    expect(p.sections[1].steps.some((s) => s.label === 'Rnd 2 and all even rnds')).toBe(true);
  });
});
