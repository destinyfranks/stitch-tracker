import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { appliesToSize, normSize, parseSizeList, resolveForSize, segment } from '../src/lib/sizes';
import { repeatTarget } from '../src/lib/progress';
import { abbreviationPairs } from '../src/lib/glossary';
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
  it('resolves alternating and dash styles', () => {
    expect(resolveForSize('Cast on 88 (96) 104 (112) 120 sts.', 5, 3)).toBe('Cast on 112 sts.');
    expect(resolveForSize('Cast on 152-168-184-204-228 stitches.', 5, 1)).toBe('Cast on 168 stitches.');
    // "Rows 1-4" is not a size group for a 5-size pattern
    expect(resolveForSize('Rows 1-4: knit.', 5, 2)).toBe('Rows 1-4: knit.');
  });
  it('resolves table rows', () => {
    expect(resolveForSize('Sleeve circ.\t48 - 36 cm\t48 - 36 cm\t50 - 38 cm', 3, 2)).toBe('Sleeve circ.: 50 - 38 cm');
  });
  it('parses size lists', () => {
    expect(parseSizeList('XS (S) M (L) XL (2XL) 3XL')).toEqual(['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']);
    expect(parseSizeList('S - M - L - XL - XXL')).toEqual(['S', 'M', 'L', 'XL', 'XXL']);
    expect(parseSizeList('XS (S, M, L, XL)')).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    expect(parseSizeList('S, M, L')).toEqual(['S', 'M', 'L']);
    expect(parseSizeList('18 [20, 22] in')).toEqual(['18 in', '20 in', '22 in']);
    expect(parseSizeList('Child (Adult)')).toEqual(['Child', 'Adult']);
  });
  it('splits abbreviation lists', () => {
    expect(abbreviationPairs('sts = stitches ch = chain')).toEqual([['sts', 'stitches'], ['ch', 'chain']]);
    expect(abbreviationPairs('k2tog = knit two together RND = round')).toEqual([['k2tog', 'knit two together'], ['RND', 'round']]);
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

  it('rebuilds measurement tables and moves intro text out of the checklist', async () => {
    const p = await load('fjord-sweater.pdf');
    expect(p.sizes).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    // intro prose is in the introduction, not in the steps
    expect(p.info.map((b) => b.title)).toEqual(expect.arrayContaining(['Design', 'Construction', 'Yarn', 'Needles', 'Notions', 'Gauge']));
    expect(p.sections.map((s) => s.title)).toEqual(['Neckband', 'Yoke', 'Body']);
    const steps = p.sections.flatMap((s) => s.steps).map((s) => s.text).join(' ');
    expect(steps).not.toMatch(/cold mornings|raglan increases, and short rows/);
    // wrapped table cells are rejoined per size
    const table = p.info.find((b) => b.title === 'Finished Measurements')!.lines;
    expect(table).toContain('Sleeve circ.\t48 - 36 cm / 19 - 14 in\t48 - 36 cm / 19 - 14 in\t48 - 36 cm / 19 - 14 in\t50 - 38 cm / 20 - 15 in\t50 - 38 cm / 20 - 15 in');
    expect(resolveForSize(table.find((l) => l.startsWith('Chest'))!, 5, 4)).toBe('Chest circ.: 120 cm / 47¼ in');
    expect(resolveForSize(p.sections[0].steps[0].text, 5, 2)).toContain('cast on 104 sts');
  });

  it('parses a DROPS-style dash pattern', async () => {
    const p = await load('harbour-cardigan.pdf');
    expect(p.sizes).toEqual(['S', 'M', 'L', 'XL', 'XXL']);
    expect(resolveForSize(p.sections[0].steps[0].text, 5, 4)).toBe('Cast on 228 stitches with circular needle 5 mm.');
  });

  it('handles a designer layout: same-size headings, split tables, comma-listed yarn', async () => {
    const p = await load('cloud-cardigan.pdf');
    expect(p.sizes).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL']);
    // only the knitting is in the checklist; everything before it is introduction
    expect(p.sections.map((s) => s.title)).toEqual(['Body']);
    expect(p.info.map((b) => b.title)).toEqual(expect.arrayContaining(['About', 'Description', 'Gauge', 'Materials', 'Yarn', 'Abbreviations']));
    // rows from both tables joined, last column kept (not mistaken for a page number)
    const all = p.info.flatMap((b) => b.lines);
    const bust = all.find((l) => l.startsWith('Bust circ.'))!;
    expect(bust.split('\t')).toHaveLength(10);
    expect(resolveForSize(bust, 9, 4)).toBe('Bust circ.: 124 / 49');
    expect(resolveForSize(bust, 9, 8)).toBe('Bust circ.: 156 / 61');
    // yarn amounts listed with commas, one per size
    const yarn = p.info.find((b) => b.title === 'Yarn')!.lines[0];
    expect(resolveForSize(yarn, 9, 2)).toBe('800g (28.2 oz) / 800m (875 yds) of super chunky yarn.');
    // list items on separate lines stay separate
    expect(p.info.find((b) => b.title === 'Materials')!.lines).toContain('Darning needle');
    expect(resolveForSize(p.sections[0].steps[0].text, 9, 8)).toContain('CO 108 sts');
  });

  it('handles real-world quirks: cover page, RW rows, caps parts, size blocks, notes', async () => {
    const p = await load('petal-cardigan.pdf');
    expect(p.title).toBe('Petal Cardigan'); // not the file name, despite the text-free cover page
    expect(p.sizes).toEqual(['XS', 'S', 'M', 'L', 'XL', '2XL']);
    expect(p.sections.map((s) => s.title)).toEqual(['The Body', 'Button Band', 'Sleeves']);
    const body = p.sections[0].steps;
    expect(body[0].kind).toBe('note'); // "Needles: …"
    expect(body.find((s) => s.label === 'RW1')?.kind).toBe('row');
    expect(body.find((s) => s.text.startsWith('rep RW1'))?.kind).toBe('repeat');
    expect(body.find((s) => s.text.startsWith('If you want it longer'))?.kind).toBe('note');
    expect(body.some((s) => s.kind === 'heading' && s.text === 'Right panel')).toBe(true);
    expect(body.find((s) => s.label === 'RW21/23/25')?.kind).toBe('row');
    // guidance is text, not a step — and a lead-in is split from the action after it
    expect(body.find((s) => s.text === 'Time to decrease to shape the neckline:')?.kind).toBe('text');
    expect(body.find((s) => s.text === 'Place st m in the first st.')?.kind).toBe('instruction');
    expect(body.find((s) => s.text === 'End of the decreasing.')?.kind).toBe('text');
    // size-limited blocks
    const band = p.sections[1].steps.filter((s) => s.kind === 'row');
    expect(band.map((s) => s.onlyFor)).toEqual([['XS', 'S', 'M'], ['L', 'XL', '2XL']]);
    const { stepApplies } = await import('../src/lib/progress');
    expect(stepApplies(band[1], p.sizes, 5)).toBe(true); // "2XL" heading matches size "2XL"
    expect(stepApplies(band[1], p.sizes, 0)).toBe(false);
    const sleeve = p.sections[2].steps;
    expect(sleeve[0].label).toBe('RND45 (45, 45, 46, 46, 46)');
    expect(appliesToSize(sleeve[1].text, p.sizes, 1)).toBe(true); // "XS/S/M:" for S
    expect(appliesToSize(sleeve[1].text, p.sizes, 4)).toBe(false); // … not for XL
    // wrapped cells "48 - 36 / 19 -" + "14" are joined; tables merged to 6 sizes
    const circ = p.info.flatMap((b) => b.lines).find((l) => l.startsWith('Sleeve circ.'))!;
    expect(circ.split('\t')).toEqual(['Sleeve circ.', '48 - 36 / 19 - 14', '48 - 36 / 19 - 14', '50 - 38 / 20 - 15', '50 - 38 / 20 - 15', '52 - 40 / 20 - 16', '52 - 40 / 20 - 16']);
  });

  it('recognises guidance lines', async () => {
    const { isNarration } = await import('../src/lib/parse');
    for (const t of ['Time to split your knit. :-)', 'To attach the fluffy parts to the cardigan:', 'You should now be left with 54 sts.', '(So 3 knits and 3 purls on each side) (see image)'])
      expect(isNarration(t), t).toBe(true);
    for (const t of ['Cast on 110 sts.', 'Repeat for the left front panel.', 'Sew buttons onto right panel ribbing.'])
      expect(isNarration(t), t).toBe(false);
  });

  it('treats XXL and 2XL as the same size', () => {
    expect(normSize('XXL')).toBe(normSize('2XL'));
    expect(appliesToSize('L/XL/2XL: knit.', ['XS', 'S', 'M', 'L', 'XL', 'XXL'], 5)).toBe(true);
  });
});
