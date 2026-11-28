import type { Pattern, Progress, Section, Step } from './types';
import { appliesToSize, normSize, resolveForSize } from './sizes';

export const defaultProgress = (p: Pattern): Progress => ({
  sizeIndex: 0,
  focusSize: true,
  done: {},
  counters: {},
  repeats: {},
  activeSection: '__info', // open on the Introduction
  notes: '',
});

/** "… 23 more times" → 23, "once more" → 1, "twice" → 2. Works on size-resolved text. */
export function repeatTarget(resolved: string): number | undefined {
  const t = resolved.toLowerCase();
  const m = t.match(/(\d+)\s+(?:more\s+)?times?\b/);
  if (m) return parseInt(m[1], 10);
  if (/\bonce more\b|\bonce\b/.test(t)) return 1;
  if (/\btwice\b/.test(t)) return 2;
  if (/\bthree times\b/.test(t)) return 3;
  return undefined;
}

export const isCheckable = (s: Step) => s.kind !== 'heading' && s.kind !== 'note' && s.kind !== 'text';

/** Does this step apply to the chosen size (size-limited block, "XS/S/M:" prefix, "-" values…)? */
export function stepApplies(step: Step, sizes: string[], sizeIndex: number) {
  if (step.onlyFor?.length && !step.onlyFor.map(normSize).includes(normSize(sizes[sizeIndex] ?? ''))) return false;
  return appliesToSize(step.text, sizes, sizeIndex);
}

export function applicableSteps(section: Section, pattern: Pattern, sizeIndex: number) {
  return section.steps.filter((s) => isCheckable(s) && stepApplies(s, pattern.sizes, sizeIndex));
}

export function sectionStats(section: Section, pattern: Pattern, progress: Progress) {
  const steps = applicableSteps(section, pattern, progress.sizeIndex);
  const done = steps.filter((s) => progress.done[s.id]).length;
  return { done, total: steps.length, pct: steps.length ? done / steps.length : 0 };
}

export function overallStats(pattern: Pattern, progress: Progress) {
  let done = 0;
  let total = 0;
  for (const s of pattern.sections) {
    const st = sectionStats(s, pattern, progress);
    done += st.done;
    total += st.total;
  }
  return { done, total, pct: total ? done / total : 0 };
}

export function nextStep(section: Section, pattern: Pattern, progress: Progress) {
  return applicableSteps(section, pattern, progress.sizeIndex).find((s) => !progress.done[s.id]);
}

export function resolved(step: Step, pattern: Pattern, sizeIndex: number) {
  return resolveForSize(step.text, pattern.sizes.length, sizeIndex);
}
