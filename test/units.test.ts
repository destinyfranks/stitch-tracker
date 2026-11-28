import { describe, expect, it } from 'vitest';
import { applyUnits, pickUnitLines, pairOrder } from '../src/lib/units';

describe('units', () => {
  it('picks one side of paired measurements', () => {
    expect(applyUnits('700g (24.7 oz) / 700m (765 yds) of yarn', 'metric')).toBe('700g / 700m of yarn');
    expect(applyUnits('700g (24.7 oz) / 700m (765 yds) of yarn', 'imperial')).toBe('24.7 oz / 765 yds of yarn');
    expect(applyUnits('Circular needles size 8mm / US 11 and 7mm / US 10', 'imperial')).toBe('Circular needles size US 11 and US 10');
    expect(applyUnits('Circular needles size 8mm / US 11 and 7mm / US 10', 'metric')).toBe('Circular needles size 8mm and 7mm');
    expect(applyUnits('Chest 88 cm / 34¾ in', 'imperial')).toBe('Chest 34¾ in');
    expect(applyUnits('25mm / 1” buttons', 'imperial')).toBe('1” buttons');
    expect(applyUnits('and 80cm & 50cm / 31.5” & 19.7” cables', 'imperial')).toBe('and 31.5” & 19.7” cables');
    expect(applyUnits('and 80cm & 50cm / 31.5” & 19.7” cables', 'metric')).toBe('and 80cm & 50cm cables');
  });
  it('handles bare table cells using the caption order', () => {
    expect(applyUnits('92 / 37', 'metric', { bare: true })).toBe('92');
    expect(applyUnits('48 - 36 / 19 - 14', 'imperial', { bare: true })).toBe('19 - 14');
    expect(pairOrder(['Measurements (in cm / inch)'])).toBe('metric-first');
    expect(pairOrder(['Measurements (inch / cm)'])).toBe('imperial-first');
  });
  it('keeps size-value markers intact', () => {
    const out = applyUnits('700g (24.7 oz) / 700m (765 yds) of yarn', 'imperial');
    expect(out.replace(/[]/g, '')).toBe('24.7 oz / 765 yds of yarn');
    expect(out.startsWith('')).toBe(true); // still highlighted
    expect(out.match(//g)!.length).toBe(out.match(//g)!.length);
  });
  it('drops the duplicate line for the other system', () => {
    const lines = ['10cm x 10cm = 12 sts on 8mm needles.', '4” x 4” = 12 sts on US 11 needles.', 'Blocked.'];
    expect(pickUnitLines(lines, 'imperial')).toEqual([lines[1], lines[2]]);
    expect(pickUnitLines(lines, 'metric')).toEqual([lines[0], lines[2]]);
  });
});
