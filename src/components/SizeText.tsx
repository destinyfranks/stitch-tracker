import { Fragment, memo } from 'react';
import { isNotApplicable, segment } from '../lib/sizes';

interface Props {
  text: string;
  sizes: string[];
  sizeIndex: number;
  /** true: show only the chosen size's value. false: show all values with the chosen one highlighted. */
  focus: boolean;
  glossary?: Record<string, string>;
}

/** Renders pattern text with per-size numbers resolved and abbreviations explained on hover. */
export const SizeText = memo(function SizeText({ text, sizes, sizeIndex, focus, glossary }: Props) {
  const segs = segment(text, sizes.length);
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
