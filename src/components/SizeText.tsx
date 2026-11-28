import { Fragment, memo } from 'react';
import { isNotApplicable, segment } from '../lib/sizes';
import { applyUnits, type Units } from '../lib/units';

interface Props {
  text: string;
  sizes: string[];
  sizeIndex: number;
  /** true: show only the chosen size's value. false: show all values with the chosen one highlighted. */
  focus: boolean;
  glossary?: Record<string, string>;
  /** show only centimeter or inch measurements where the pattern gives both */
  units?: Units;
}

/** Renders pattern text with per-size numbers resolved and abbreviations explained on hover. */
export const SizeText = memo(function SizeText({ text, sizes, sizeIndex, focus, glossary, units }: Props) {
  const segs = segment(text, sizes.length);
  if (focus) {
    // Resolve to the chosen size with markers around size values, then pick units on the
    // whole sentence (pairs like 36" / 91.5 cm span several size groups), then render.
    const sizeSegs = segs.filter((s) => s.kind === 'size');
    let marked = segs
      .map((s) => {
        if (s.kind === 'text') return s.text;
        const v = s.values![sizeIndex] ?? '';
        return '\uE000' + (isNotApplicable(v) ? '—' : v) + '\uE001';
      })
      .join('');
    if (units) marked = applyUnits(marked, units);
    const parts: { mark: boolean; text: string }[] = [];
    let on = false;
    let buf = '';
    for (const ch of marked) {
      if (ch === '\uE000' || ch === '\uE001') {
        const next = ch === '\uE000';
        if (next !== on) { if (buf) parts.push({ mark: on, text: buf }); buf = ''; on = next; }
      } else buf += ch;
    }
    if (buf) parts.push({ mark: on, text: buf });
    const marks = parts.filter((p) => p.mark).length;
    let m = 0;
    return (
      <>
        {parts.map((p, i) => {
          if (!p.mark) return <Gloss key={i} text={p.text} glossary={glossary} />;
          const seg = marks === sizeSegs.length ? sizeSegs[m++] : undefined;
          const title = seg ? `All sizes — ${sizes.map((n, j) => `${n}: ${seg.values![j]}`).join('  ·  ')}` : undefined;
          return <mark key={i} className={'sz' + (p.text === '—' ? ' sz-na' : '')} title={title}>{p.text}</mark>;
        })}
      </>
    );
  }
  return (
    <>
      {segs.map((s, i) => {
        if (s.kind === 'text') return <Gloss key={i} text={s.text} glossary={glossary} />;
        const values = s.values!;
        const all = sizes.map((n, j) => `${n}: ${values[j]}`).join('  ·  ');
        if (focus) {
          const v = values[sizeIndex];
          return (
            <mark key={i} className={'sz' + (isNotApplicable(v) ? ' sz-na' : '')} title={`All sizes — ${all}`}>
              {isNotApplicable(v) ? '—' : v}
            </mark>
          );
        }
        return (
          <span key={i} className="sz-all" title={all}>
            {values.map((v, j) => (
              <Fragment key={j}>
                {j === 1 ? ' (' : j > 1 ? ', ' : ''}
                <span className={j === sizeIndex ? 'sz' : 'sz-other'}>{v}</span>
                {j === values.length - 1 && values.length > 1 ? ')' : ''}
              </Fragment>
            ))}
          </span>
        );
      })}
    </>
  );
});

function Gloss({ text, glossary }: { text: string; glossary?: Record<string, string> }) {
  if (!glossary) return <>{text}</>;
  const parts = text.split(/([A-Za-z][A-Za-z0-9&]*)/);
  return (
    <>
      {parts.map((p, i) => {
        const def = i % 2 === 1 ? glossary[p.toLowerCase()] : undefined;
        if (!def || p.length < 2) return p;
        return (
          <abbr key={i} title={def}>
            {p}
          </abbr>
        );
      })}
    </>
  );
}
