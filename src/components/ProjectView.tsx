import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InfoBlock, Project, Section, Step, StepKind } from '../lib/types';
import { SizeText } from './SizeText';
import { Counter } from './Counter';
import { PdfPane } from './PdfPane';
import { abbreviationPairs, buildGlossary } from '../lib/glossary';
import { appliesToSize, parseSizeList, segment } from '../lib/sizes';
import { nextStep, overallStats, repeatTarget, resolved, sectionStats } from '../lib/progress';
import { uid } from '../lib/parse';

interface Props {
  project: Project;
  pdf: Uint8Array | undefined;
  onChange: (p: Project) => void;
  onBack: () => void;
  onReparse: () => void;
}

const INFO = '__info';
const NOTES = '__notes';

export function ProjectView({ project, pdf, onChange, onBack, onReparse }: Props) {
  const { pattern, progress } = project;
  const [editing, setEditing] = useState(false);
  const [showPdf, setShowPdf] = useState(false);
  const [pdfPage, setPdfPage] = useState(1);
  const [hideOther, setHideOther] = useState(true);
  const glossary = useMemo(() => buildGlossary(pattern.info), [pattern.info]);

  const active = progress.activeSection ?? pattern.sections[0]?.id ?? INFO;
  const section = pattern.sections.find((s) => s.id === active);
  const overall = overallStats(pattern, progress);
  const current = section ? nextStep(section, pattern, progress) : undefined;

  const update = useCallback(
    (fn: (p: Project) => Project) => onChange(fn(structuredClone(project))),
    [project, onChange],
  );
  const setProgress = (patch: Partial<Project['progress']>) => update((p) => ({ ...p, progress: { ...p.progress, ...patch } }));
  const toggle = (id: string, value?: boolean) =>
    update((p) => { p.progress.done[id] = value ?? !p.progress.done[id]; return p; });
  const setCounter = (n: number) => section && update((p) => { p.progress.counters[section.id] = n; return p; });
  const editPattern = (fn: (pat: Project['pattern']) => void) => update((p) => { fn(p.pattern); return p; });

  // Keyboard: space/enter = finish current step, +/- = row counter
  const stateRef = useRef({ current, section, progress });
  stateRef.current = { current, section, progress };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || (e.target as HTMLElement).closest('input, textarea, select, button')) return;
      const { current, section, progress } = stateRef.current;
      if (!section) return;
      if ((e.key === ' ' || e.key === 'Enter') && current) { e.preventDefault(); toggle(current.id, true); }
      if (e.key === '+' || e.key === '=' || e.key === 'ArrowUp') { e.preventDefault(); setCounter((progress.counters[section.id] ?? 0) + 1); }
      if (e.key === '-' || e.key === 'ArrowDown') { e.preventDefault(); setCounter(Math.max(0, (progress.counters[section.id] ?? 0) - 1)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // keep the current step in view when it changes
  useEffect(() => {
    if (current) document.getElementById(`step-${current.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const openPage = (n: number) => { setPdfPage(Math.min(Math.max(1, n), pattern.pageCount)); setShowPdf(true); };

  function exportBackup() {
    const blob = new Blob([JSON.stringify({ app: 'stitch-tracker', version: 1, project }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${pattern.title.replace(/[^\w\- ]+/g, '').trim() || 'pattern'}.stitch.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return (
    <div className={'project' + (showPdf ? ' with-pdf' : '')}>
      <header className="project-head">
        <button className="btn ghost sm" onClick={onBack} aria-label="Back to projects">‹ Projects</button>
        <div className="project-title">
          {editing ? (
            <input className="title-input" value={pattern.title} onChange={(e) => editPattern((p) => { p.title = e.target.value; })} aria-label="Pattern title" />
          ) : (
            <h1>{pattern.title}</h1>
          )}
          {pattern.designer && <span className="muted small">by {pattern.designer}</span>}
        </div>
        <div className="overall" title={`${overall.done} of ${overall.total} steps`}>
          <span className="bar"><span style={{ width: `${overall.pct * 100}%` }} /></span>
          <span className="small">{Math.round(overall.pct * 100)}%</span>
        </div>
        <div className="head-actions">
          <button className={'btn sm ' + (showPdf ? 'primary' : 'ghost')} onClick={() => setShowPdf((v) => !v)} aria-pressed={showPdf}>PDF</button>
          <button className={'btn sm ' + (editing ? 'primary' : 'ghost')} onClick={() => setEditing((v) => !v)} aria-pressed={editing}>{editing ? 'Done editing' : 'Edit'}</button>
          <details className="menu">
            <summary className="btn ghost sm" aria-label="More actions">•••</summary>
            <div className="menu-pop">
              <button onClick={exportBackup}>Export backup (.json)</button>
              {pdf && <button onClick={() => { if (confirm('Re-read the PDF with the latest version of the reader? Your size and notes are kept, but checkmarks, counters and edits are reset.')) onReparse(); }}>Re-read PDF</button>}
              <button onClick={() => { if (confirm('Clear all checkmarks, counters and tallies for this project?')) setProgress({ done: {}, counters: {}, repeats: {} }); }}>Reset progress</button>
            </div>
          </details>
        </div>
      </header>

      <SizeBar
        sizes={pattern.sizes}
        sizeIndex={progress.sizeIndex}
        focus={progress.focusSize}
        editing={editing}
        onSize={(i) => setProgress({ sizeIndex: i })}
        onFocus={(f) => setProgress({ focusSize: f })}
        onRename={(sizes) => editPattern((p) => { p.sizes = sizes; })}
      />

      <div className="project-body">
        <nav className="sidebar" aria-label="Sections">
          <button className={'nav-item' + (active === INFO ? ' active' : '')} onClick={() => setProgress({ activeSection: INFO })}>
            <span>Introduction</span>
          </button>
          <div className="nav-label muted small">Sections</div>
          {pattern.sections.map((s) => {
            const st = sectionStats(s, pattern, progress);
            const complete = st.total > 0 && st.done === st.total;
            return (
              <button key={s.id} className={'nav-item' + (active === s.id ? ' active' : '') + (complete ? ' complete' : '')} onClick={() => setProgress({ activeSection: s.id })}>
                <span className="nav-title">{complete ? '✓ ' : ''}{s.title}</span>
                <span className="nav-meta small muted">{st.done}/{st.total}</span>
                <span className="bar thin"><span style={{ width: `${st.pct * 100}%` }} /></span>
              </button>
            );
          })}
          {editing && (
            <button className="btn ghost sm add" onClick={() => editPattern((p) => { const s: Section = { id: uid('sec'), title: 'New section', steps: [] }; p.sections.push(s); })}>+ Add section</button>
          )}
          <button className={'nav-item' + (active === NOTES ? ' active' : '')} onClick={() => setProgress({ activeSection: NOTES })}>
            <span>My notes</span>
          </button>
        </nav>

        <main className="steps-col">
          {active === INFO && (
            <IntroView
              project={project}
              glossary={glossary}
              onToggleNeed={(key) => toggle(key)}
              onStart={() => pattern.sections[0] && setProgress({ activeSection: pattern.sections[0].id })}
            />
          )}
          {active === NOTES && (
            <div className="notes">
              <h2>My notes</h2>
              <textarea value={progress.notes} onChange={(e) => setProgress({ notes: e.target.value })} placeholder="Modifications, yarn dye lot, where you left off…" rows={14} />
            </div>
          )}
          {section && (
            <>
              <div className="section-head">
                {editing ? (
                  <div className="row-gap grow">
                    <input className="grow" value={section.title} aria-label="Section title" onChange={(e) => editPattern((p) => { p.sections.find((s) => s.id === section.id)!.title = e.target.value; })} />
                    <button className="btn ghost sm danger" onClick={() => {
                      if (!confirm(`Delete section “${section.title}”?`)) return;
                      update((p) => { p.pattern.sections = p.pattern.sections.filter((s) => s.id !== section.id); p.progress.activeSection = p.pattern.sections[0]?.id ?? INFO; return p; });
                    }}>Delete section</button>
                  </div>
                ) : (
                  <h2>{section.title}</h2>
                )}
                {!editing && (
                  <label className="switch small">
                    <input type="checkbox" checked={hideOther} onChange={(e) => setHideOther(e.target.checked)} />
                    Hide steps for other sizes
                  </label>
                )}
              </div>

              <ol className="steps">
                {section.steps.map((step, i) => {
                  const applies = appliesToSize(step.text, pattern.sizes, progress.sizeIndex);
                  if (!applies && hideOther && !editing) return null;
                  return editing ? (
                    <EditStep
                      key={step.id}
                      step={step}
                      onChange={(patch) => editPattern((p) => { Object.assign(p.sections.find((s) => s.id === section.id)!.steps[i], patch); })}
                      onDelete={() => editPattern((p) => { p.sections.find((s) => s.id === section.id)!.steps.splice(i, 1); })}
                      onAddBelow={() => editPattern((p) => { p.sections.find((s) => s.id === section.id)!.steps.splice(i + 1, 0, { id: uid('s'), kind: 'instruction', text: '', page: step.page }); })}
                      onMove={(d) => editPattern((p) => {
                        const steps = p.sections.find((s) => s.id === section.id)!.steps;
                        const j = i + d;
                        if (j < 0 || j >= steps.length) return;
                        [steps[i], steps[j]] = [steps[j], steps[i]];
                      })}
                    />
                  ) : (
                    <StepItem
                      key={step.id}
                      step={step}
                      project={project}
                      glossary={glossary}
                      applies={applies}
                      isCurrent={current?.id === step.id}
                      onToggle={() => toggle(step.id)}
                      onTally={(n) => update((p) => {
                        p.progress.repeats[step.id] = n;
                        const target = repeatTarget(resolved(step, p.pattern, p.progress.sizeIndex));
                        if (target !== undefined && n >= target) p.progress.done[step.id] = true;
                        return p;
                      })}
                      onPage={() => openPage(step.page)}
                    />
                  );
                })}
                {editing && (
                  <li>
                    <button className="btn ghost sm add" onClick={() => editPattern((p) => { p.sections.find((s) => s.id === section.id)!.steps.push({ id: uid('s'), kind: 'instruction', text: '', page: 1 }); })}>+ Add step</button>
                  </li>
                )}
              </ol>
              {!editing && sectionStats(section, pattern, progress).pct === 1 && (
                <div className="celebrate">
                  <strong>{section.title} complete!</strong>
                  {(() => {
                    const idx = pattern.sections.indexOf(section);
                    const next = pattern.sections[idx + 1];
                    return next ? <button className="btn primary sm" onClick={() => setProgress({ activeSection: next.id })}>Continue to {next.title} ›</button> : <span> That's the whole pattern. 🎉</span>;
                  })()}
                </div>
              )}
              {!editing && (
                <div className="dock">
                  <Counter value={progress.counters[section.id] ?? 0} onChange={setCounter} label="Row counter" />
                  <span className="muted small kbd-hint">Space: finish step · +/−: count rows</span>
                </div>
              )}
            </>
          )}
        </main>

        {showPdf && <PdfPane bytes={pdf} page={pdfPage} pageCount={pattern.pageCount} onPage={(n) => setPdfPage(Math.min(Math.max(1, n), pattern.pageCount))} onClose={() => setShowPdf(false)} />}
      </div>
    </div>
  );
}

function SizeBar({ sizes, sizeIndex, focus, editing, onSize, onFocus, onRename }: {
  sizes: string[]; sizeIndex: number; focus: boolean; editing: boolean;
  onSize: (i: number) => void; onFocus: (f: boolean) => void; onRename: (s: string[]) => void;
}) {
  const [draft, setDraft] = useState(sizes.join(', '));
  useEffect(() => setDraft(sizes.join(', ')), [sizes]);
  if (editing) {
    return (
      <div className="sizebar">
        <label className="small grow">
          Sizes (comma separated, smallest first — the count must match the numbers in parentheses)
          <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => { const s = draft.split(',').map((x) => x.trim()).filter(Boolean); if (s.length) onRename(s); }} />
        </label>
      </div>
    );
  }
  if (sizes.length < 2) return <div className="sizebar"><span className="muted small">One size</span></div>;
  return (
    <div className="sizebar">
      <span className="small muted">Size</span>
      <div className="chips" role="radiogroup" aria-label="Size">
        {sizes.map((s, i) => (
          <button key={i} role="radio" aria-checked={i === sizeIndex} className={'chip' + (i === sizeIndex ? ' on' : '')} onClick={() => onSize(i)}>{s}</button>
        ))}
      </div>
      <div className="seg" role="group" aria-label="Number display">
        <button className={focus ? 'on' : ''} aria-pressed={focus} onClick={() => onFocus(true)}>My size only</button>
        <button className={!focus ? 'on' : ''} aria-pressed={!focus} onClick={() => onFocus(false)}>All sizes</button>
      </div>
    </div>
  );
}

function StepItem({ step, project, glossary, applies, isCurrent, onToggle, onTally, onPage }: {
  step: Step; project: Project; glossary: Record<string, string>; applies: boolean; isCurrent: boolean;
  onToggle: () => void; onTally: (n: number) => void; onPage: () => void;
}) {
  const { pattern, progress } = project;
  if (step.kind === 'heading') return <li className="step-heading"><h3>{step.text}</h3></li>;
  const done = !!progress.done[step.id];
  const tally = progress.repeats[step.id] ?? 0;
  const target = step.kind === 'repeat' ? repeatTarget(resolved(step, pattern, progress.sizeIndex)) : undefined;
  const sizeLabel = pattern.sizes[progress.sizeIndex];
  return (
    <li id={`step-${step.id}`} className={['step', done && 'done', isCurrent && 'current', !applies && 'na'].filter(Boolean).join(' ')}>
      <button className="check" role="checkbox" aria-checked={done} onClick={(e) => { onToggle(); if (e.detail > 0) e.currentTarget.blur(); /* mouse click: let Space go back to "finish current step" */ }} disabled={!applies} aria-label={done ? 'Mark not done' : 'Mark done'}>
        {done ? '✓' : ''}
      </button>
      <div className="step-body" onClick={(e) => { if (applies && !(e.target as HTMLElement).closest('button, abbr')) onToggle(); }}>
        {isCurrent && <span className="here">You are here</span>}
        {step.label && <span className="label">{step.label}</span>}
        <span className="text">
          <SizeText text={step.text} sizes={pattern.sizes} sizeIndex={progress.sizeIndex} focus={progress.focusSize} glossary={glossary} />
        </span>
        {!applies && <span className="na-tag small">Not for size {sizeLabel}</span>}
        {step.kind === 'repeat' && applies && (
          <span className="tally" onClick={(e) => e.stopPropagation()}>
            <button className="btn ghost sm" onClick={() => onTally(Math.max(0, tally - 1))} aria-label="One fewer repeat">−</button>
            <span className="small">
              Repeats done: <strong>{tally}</strong>{target !== undefined ? ` / ${target}` : ''}
            </span>
            <button className="btn ghost sm" onClick={() => onTally(tally + 1)} aria-label="One more repeat">+</button>
          </span>
        )}
      </div>
      <button className="page-link small" onClick={onPage} title="Show this page of the PDF">p.{step.page}</button>
    </li>
  );
}

function EditStep({ step, onChange, onDelete, onAddBelow, onMove }: {
  step: Step; onChange: (p: Partial<Step>) => void; onDelete: () => void; onAddBelow: () => void; onMove: (d: number) => void;
}) {
  return (
    <li className="step editing">
      <div className="edit-grid">
        <select value={step.kind} onChange={(e) => onChange({ kind: e.target.value as StepKind })} aria-label="Step type">
          <option value="instruction">Instruction</option>
          <option value="row">Row / round</option>
          <option value="repeat">Repeat</option>
          <option value="heading">Sub-heading</option>
        </select>
        {step.kind !== 'heading' && (
          <input placeholder="Label (e.g. Row 3 (RS))" value={step.label ?? ''} onChange={(e) => onChange({ label: e.target.value || undefined })} aria-label="Step label" />
        )}
        <textarea value={step.text} rows={Math.max(2, Math.ceil(step.text.length / 70))} onChange={(e) => onChange({ text: e.target.value })} aria-label="Step text" />
        <div className="row-gap">
          <button className="btn ghost sm" onClick={() => onMove(-1)} aria-label="Move up">↑</button>
          <button className="btn ghost sm" onClick={() => onMove(1)} aria-label="Move down">↓</button>
          <button className="btn ghost sm" onClick={onAddBelow}>+ Step below</button>
          <button className="btn ghost sm danger" onClick={onDelete}>Delete</button>
        </div>
      </div>
    </li>
  );
}

const ABOUT_RE = /about|intro|overview|description|design|story|construction|information|before you begin|^notes?$|pattern notes|designer/i;
const NEED_RE = /yarn|needle|hook|notion|material|suppl|accessor|tool|equipment|yardage|you will need|you'll need|fiber/i;
const GAUGE_RE = /gauge|tension/i;
const SIZE_RE = /^siz|measure|to fit|fit$|ease|bust|chest|length|circ|schematic/i;

/** Split "yarn; needles; markers" into separate items (not inside parentheses). */
function splitItems(line: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let buf = '';
  for (const ch of line) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (ch === ';' && depth === 0) { if (buf.trim()) out.push(buf.trim()); buf = ''; } else buf += ch;
  }
  if (buf.trim()) out.push(buf.trim().replace(/\.$/, ''));
  return out;
}

function IntroView({ project, glossary, onToggleNeed, onStart }: {
  project: Project; glossary: Record<string, string>; onToggleNeed: (key: string) => void; onStart: () => void;
}) {
  const { pattern, progress } = project;
  const st = (t: string) => <SizeText text={t} sizes={pattern.sizes} sizeIndex={progress.sizeIndex} focus={progress.focusSize} glossary={glossary} />;
  const hasSize = (l: string) => segment(l, pattern.sizes.length).some((s) => s.kind === 'size');

  const about = pattern.info.filter((b) => ABOUT_RE.test(b.title) && !NEED_RE.test(b.title));
  const need = pattern.info.filter((b) => NEED_RE.test(b.title));
  const gauge = pattern.info.filter((b) => GAUGE_RE.test(b.title));
  const sizing = pattern.info.filter((b) => SIZE_RE.test(b.title) && !need.includes(b) && !gauge.includes(b));
  const other = pattern.info.filter((b) => !about.includes(b) && !need.includes(b) && !gauge.includes(b) && !sizing.includes(b));

  // Table rows go in the size table wherever they appear; other per-size lines (outside
  // the materials list) do too when they sit under a sizing heading.
  const isTableRow = (l: string) => l.includes('\t') && hasSize(l);
  const tableRows = pattern.info.filter((b) => !need.includes(b)).flatMap((b) =>
    b.lines.filter((l) => isTableRow(l) || (hasSize(l) && (sizing.includes(b) || other.includes(b)))).map((l) => ({ b, l })));
  const shown = (b: InfoBlock) => b.lines.filter((l) => !isTableRow(l) && !(hasSize(l) && (sizing.includes(b) || other.includes(b))));
  const sizeName = pattern.sizes[progress.sizeIndex];
  const firstSection = pattern.sections[0];

  // keep the chosen size's column visible when the table is wider than the screen
  const tableRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wrap = tableRef.current;
    const cell = wrap?.querySelector<HTMLElement>('th.on');
    if (wrap && cell && wrap.scrollWidth > wrap.clientWidth) {
      wrap.scrollTo({ left: cell.offsetLeft - wrap.clientWidth / 2 + cell.offsetWidth / 2, behavior: 'smooth' });
    }
  }, [progress.sizeIndex]);

  return (
    <div className="info">
      <div className="intro-head">
        <h2>Introduction</h2>
        {firstSection && <button className="btn primary sm" onClick={onStart}>Start knitting: {firstSection.title} ›</button>}
      </div>

      {about.length > 0 && (
        <section className="intro-about">
          {about.map((b, i) => (
            <div key={i}>
              {!/^about$/i.test(b.title) && <h3>{b.title}</h3>}
              {shown(b).flatMap((l) => l.split(/\n\n+/)).map((l, j) => <p key={j}>{st(l)}</p>)}
            </div>
          ))}
        </section>
      )}

      <section className="info-block">
        <h3>What you’ll need{pattern.sizes.length > 1 ? <span className="muted small"> · size {sizeName}</span> : null}</h3>
        {need.length === 0 ? (
          <p className="muted">No materials list was found in this PDF. Check the PDF or add them to “My notes”.</p>
        ) : (
          <ul className="needs">
            {need.flatMap((b) => b.lines.flatMap(splitItems).map((item, i) => {
              const key = `need:${b.title}:${i}:${item.slice(0, 24)}`;
              const have = !!progress.done[key];
              return (
                <li key={key} className={have ? 'have' : ''}>
                  <label>
                    <input type="checkbox" checked={have} onChange={() => onToggleNeed(key)} />
                    <span><span className="need-kind">{b.title}</span> {st(item)}</span>
                  </label>
                </li>
              );
            }))}
          </ul>
        )}
      </section>

      {gauge.map((b, i) => (
        <section key={i} className="info-block">
          <h3>{b.title}</h3>
          {shown(b).map((l, j) => <p key={j}>{st(l)}</p>)}
        </section>
      ))}

      {(tableRows.length > 0 || sizing.some((b) => shown(b).length)) && (
        <section className="info-block">
          <h3>Sizes & measurements</h3>
          {pattern.sizes.length > 1 && tableRows.length > 0 && (
            <div className="table-wrap" ref={tableRef}>
              <table className="size-table">
                <thead>
                  <tr>
                    <th></th>
                    {pattern.sizes.map((s, i) => <th key={i} className={i === progress.sizeIndex ? 'on' : ''}>{s}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map(({ b, l }, r) => {
                    const segs = segment(l, pattern.sizes.length);
                    const first = segs.find((s) => s.kind === 'size')!;
                    const prefix = segs.slice(0, segs.indexOf(first)).map((s) => s.text).join('').replace(/[\s:,;–—-]+$/, '').trim();
                    const after = segs.slice(segs.indexOf(first) + 1).filter((s) => s.kind === 'text').map((s) => s.text).join('').trim();
                    const unit = /^(cm|mm|in|"|”|g|m|yds?|sts?)\b/i.test(after) ? ' ' + after.split(/\s|\//)[0] : '';
                    return (
                      <tr key={r}>
                        <th scope="row">{prefix || b.title}</th>
                        {first.values!.map((v, i) => (
                          // keep "48 - 36" together; allow a line break only after " / "
                          <td key={i} className={i === progress.sizeIndex ? 'on' : ''}>
                            {v.split(/\s*\/\s*/).map((part, k, arr) => (
                              <Fragment key={k}><span className="nowrap">{part}{k < arr.length - 1 ? ' /' : ''}</span>{k < arr.length - 1 ? ' ' : ''}</Fragment>
                            ))}{unit}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {sizing.flatMap((b) => b.lines
            .filter((l) => !hasSize(l) && parseSizeList(l)?.length !== pattern.sizes.length) // the size list itself is the table header
            .map((l, j) => <p key={b.title + j}>{st(l)}</p>))}
        </section>
      )}

      {other.length > 0 && (
        <div className="info-grid">
          {other.map((b, i) => {
            const lines = shown(b);
            if (!lines.length) return null;
            const pairs = /abbrev|glossary/i.test(b.title) ? lines.flatMap(abbreviationPairs) : [];
            return (
              <section key={i} className="info-block">
                <h3>{b.title}</h3>
                {pairs.length >= lines.length ? (
                  <dl className="abbr-list">
                    {pairs.map(([k, v], j) => <div key={j}><dt>{k}</dt><dd>{v}</dd></div>)}
                  </dl>
                ) : lines.map((l, j) => <p key={j}>{st(l)}</p>)}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
