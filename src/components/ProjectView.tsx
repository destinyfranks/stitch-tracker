import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InfoBlock, Project, Section, Step, StepKind } from '../lib/types';
import { SizeText } from './SizeText';
import { Counter } from './Counter';
import { PdfPane } from './PdfPane';
import { abbreviationPairs, buildGlossary } from '../lib/glossary';
import { parseSizeList, segment } from '../lib/sizes';
import { nextStep, repeatTarget, resolved, sectionStats, stepApplies } from '../lib/progress';
import { applyUnits, hasBothSystems, pairOrder, pickUnitLines, type PairOrder, type Units } from '../lib/units';
import { uid } from '../lib/parse';

interface Props {
  project: Project;
  pdf: Uint8Array | undefined;
  onChange: (p: Project) => void;
  onBack: () => void;
  onReparse: () => void;
}

const INFO = '__info';
const SIZING = '__sizing';
const MATERIALS = '__materials';
const NOTES = '__notes';
const PAGES: Record<string, string> = { [INFO]: 'Introduction', [SIZING]: 'Sizing', [MATERIALS]: 'Required Materials', [NOTES]: 'My notes' };

export function ProjectView({ project, pdf, onChange, onBack, onReparse }: Props) {
  const { pattern, progress } = project;
  const [editing, setEditing] = useState(false);
  const [showPdf, setShowPdf] = useState(false);
  const [pdfPage, setPdfPage] = useState(1);
  const [hideOther, setHideOther] = useState(true);
  const glossary = useMemo(() => buildGlossary(pattern.info), [pattern.info]);
  const allText = useMemo(() => [...pattern.info.flatMap((b) => b.lines), ...pattern.sections.flatMap((s) => s.steps.map((st) => st.text))], [pattern]);
  const showUnits = useMemo(() => hasBothSystems(allText), [allText]);
  const order = useMemo(() => pairOrder(allText), [allText]);
  const units: Units | undefined = showUnits ? progress.units ?? 'metric' : undefined;

  const active = progress.activeSection ?? INFO;
  const section = pattern.sections.find((s) => s.id === active);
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
  const go = (id: string) => { setProgress({ activeSection: id }); window.scrollTo({ top: 0, behavior: 'smooth' }); };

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

  const view: ViewCtx = { project, glossary, units, order };
  const pageTitle = section ? section.title : PAGES[active] ?? 'Introduction';
  const firstOpen = pattern.sections.find((s) => sectionStats(s, pattern, progress).pct < 1) ?? pattern.sections[0];

  return (
    <div className={'project' + (showPdf ? ' with-pdf' : '')}>
      <div className="project-top">
        <button className="back" onClick={onBack}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8H3m4-4L3 8l4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Back to my projects
        </button>
        <div className="title-row">
          {editing ? (
            <input className="title-input" value={pattern.title} onChange={(e) => editPattern((p) => { p.title = e.target.value; })} aria-label="Pattern title" />
          ) : (
            <h1>{pattern.title}</h1>
          )}
          {pattern.designer && <span className="byline">by {pattern.designer}</span>}
          <span className="spacer" />
          <div className="head-actions">
            <button className={'text-btn' + (showPdf ? ' on' : '')} onClick={() => setShowPdf((v) => !v)} aria-pressed={showPdf}>View PDF</button>
            <button className={'text-btn' + (editing ? ' on' : '')} onClick={() => setEditing((v) => !v)} aria-pressed={editing}>{editing ? 'Done editing' : 'Edit'}</button>
            <details className="menu">
              <summary className="text-btn" aria-label="More actions">•••</summary>
              <div className="menu-pop">
                <button onClick={exportBackup}>Export backup (.json)</button>
                {pdf && <button onClick={() => { if (confirm('Re-read the PDF with the latest version of the reader? Your size and notes are kept, but checkmarks, counters and edits are reset.')) onReparse(); }}>Re-read PDF</button>}
                <button onClick={() => { if (confirm('Clear all checkmarks, counters and tallies for this project?')) setProgress({ done: {}, counters: {}, repeats: {} }); }}>Reset progress</button>
              </div>
            </details>
          </div>
        </div>
        <p className="lede">{pattern.sizes.length > 1 ? 'Select a size to tailor instructions to you.' : 'One size — follow along step by step.'}</p>
        {editing && <SizeEditor sizes={pattern.sizes} onRename={(sizes) => editPattern((p) => { p.sizes = sizes; })} />}
      </div>

      <div className="project-body">
        <nav className="sidebar" aria-label="Pattern sections">
          {[INFO, SIZING, MATERIALS].map((id) => (
            <button key={id} className={'nav-item' + (active === id ? ' active' : '')} aria-current={active === id ? 'page' : undefined} onClick={() => go(id)}>
              {PAGES[id]}
            </button>
          ))}
          <button className={'nav-item' + (section ? ' active' : '')} onClick={() => firstOpen && go(firstOpen.id)}>Instructions</button>
          <ul className="nav-sections">
            {pattern.sections.map((s) => {
              const st = sectionStats(s, pattern, progress);
              return (
                <li key={s.id}>
                  <button className={'nav-sub' + (active === s.id ? ' active' : '')} aria-current={active === s.id ? 'page' : undefined} onClick={() => go(s.id)}>
                    <ProgressRing pct={st.pct} />
                    <span>{s.title}</span>
                    <span className="sr-only">{st.done} of {st.total} steps done</span>
                  </button>
                </li>
              );
            })}
            {editing && (
              <li><button className="text-btn add" onClick={() => editPattern((p) => { const s: Section = { id: uid('sec'), title: 'New section', steps: [] }; p.sections.push(s); })}>+ Add section</button></li>
            )}
          </ul>
          <button className={'nav-item' + (active === NOTES ? ' active' : '')} onClick={() => go(NOTES)}>My notes</button>
        </nav>

        <main className="main">
          <div className="main-head">
            {section && editing ? (
              <input className="section-input" value={section.title} aria-label="Section title" onChange={(e) => editPattern((p) => { p.sections.find((s) => s.id === section.id)!.title = e.target.value; })} />
            ) : (
              <h2>{pageTitle}</h2>
            )}
            <div className="controls">
              {units && (
                <div className="seg" role="group" aria-label="Units">
                  <button className={units === 'metric' ? 'on' : ''} aria-pressed={units === 'metric'} onClick={() => setProgress({ units: 'metric' })}>Centimeters</button>
                  <button className={units === 'imperial' ? 'on' : ''} aria-pressed={units === 'imperial'} onClick={() => setProgress({ units: 'imperial' })}>Inches</button>
                </div>
              )}
              {pattern.sizes.length > 1 && (
                <label className="size-select">
                  <span className="sr-only">Size</span>
                  <select value={progress.sizeIndex} onChange={(e) => setProgress({ sizeIndex: Number(e.target.value) })}>
                    {pattern.sizes.map((s, i) => <option key={i} value={i}>Size {s}</option>)}
                  </select>
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </label>
              )}
            </div>
          </div>

          <div className="panel">
            {active === INFO && <IntroPage view={view} onStart={() => firstOpen && go(firstOpen.id)} />}
            {active === SIZING && <SizingPage view={view} />}
            {active === MATERIALS && <MaterialsPage view={view} onToggleNeed={(key) => toggle(key)} />}
            {active === NOTES && (
              <textarea className="notes" value={progress.notes} onChange={(e) => setProgress({ notes: e.target.value })} placeholder="Modifications, yarn dye lot, where you left off…" rows={14} aria-label="My notes" />
            )}
            {section && (
              <>
                <div className="section-tools">
                  {editing ? (
                    <button className="text-btn danger" onClick={() => {
                      if (!confirm(`Delete section “${section.title}”?`)) return;
                      update((p) => { p.pattern.sections = p.pattern.sections.filter((s) => s.id !== section.id); p.progress.activeSection = INFO; return p; });
                    }}>Delete section</button>
                  ) : (
                    <>
                      <span className="muted small">{(() => { const st = sectionStats(section, pattern, progress); return `${st.done} of ${st.total} steps done`; })()}</span>
                      <label className="switch small">
                        <input type="checkbox" checked={hideOther} onChange={(e) => setHideOther(e.target.checked)} />
                        Hide steps for other sizes
                      </label>
                    </>
                  )}
                </div>
                <ol className="steps">
                  {section.steps.map((step, i) => {
                    const applies = stepApplies(step, pattern.sizes, progress.sizeIndex);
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
                        view={view}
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
                      <button className="text-btn add" onClick={() => editPattern((p) => { p.sections.find((s) => s.id === section.id)!.steps.push({ id: uid('s'), kind: 'instruction', text: '', page: 1 }); })}>+ Add step</button>
                    </li>
                  )}
                </ol>
                {!editing && sectionStats(section, pattern, progress).pct === 1 && (
                  <div className="celebrate">
                    <strong>{section.title} complete!</strong>
                    {(() => {
                      const next = pattern.sections[pattern.sections.indexOf(section) + 1];
                      return next ? <button className="btn primary sm" onClick={() => go(next.id)}>Continue to {next.title}</button> : <span>That’s the whole pattern. 🎉</span>;
                    })()}
                  </div>
                )}
              </>
            )}
          </div>
          {section && !editing && (
            <div className="dock">
              <Counter value={progress.counters[section.id] ?? 0} onChange={setCounter} label="Row counter" />
              <span className="muted small kbd-hint">Space: finish step · +/−: count rows</span>
            </div>
          )}
        </main>

        {showPdf && <PdfPane bytes={pdf} page={pdfPage} pageCount={pattern.pageCount} onPage={(n) => setPdfPage(Math.min(Math.max(1, n), pattern.pageCount))} onClose={() => setShowPdf(false)} />}
      </div>
    </div>
  );
}

interface ViewCtx { project: Project; glossary: Record<string, string>; units?: Units; order: PairOrder }

/** Pattern text for the chosen size and units. */
function T({ view, text }: { view: ViewCtx; text: string }) {
  const { pattern, progress } = view.project;
  return <SizeText text={text} sizes={pattern.sizes} sizeIndex={progress.sizeIndex} focus glossary={view.glossary} units={view.units} />;
}

function ProgressRing({ pct }: { pct: number }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  const done = pct >= 1;
  return (
    <svg className={'ring' + (done ? ' done' : '')} width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <circle cx="11" cy="11" r={r} className="ring-track" />
      {pct > 0 && !done && <circle cx="11" cy="11" r={r} className="ring-fill" strokeDasharray={`${c * pct} ${c}`} transform="rotate(-90 11 11)" />}
      {done && <path d="M7 11.5l2.6 2.6L15 8.6" className="ring-check" />}
    </svg>
  );
}

function SizeEditor({ sizes, onRename }: { sizes: string[]; onRename: (s: string[]) => void }) {
  const [draft, setDraft] = useState(sizes.join(', '));
  useEffect(() => setDraft(sizes.join(', ')), [sizes]);
  return (
    <label className="size-editor small">
      Sizes (comma separated, smallest first — the count must match the numbers in parentheses)
      <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => { const s = draft.split(',').map((x) => x.trim()).filter(Boolean); if (s.length) onRename(s); }} />
    </label>
  );
}

function StepItem({ step, view, applies, isCurrent, onToggle, onTally, onPage }: {
  step: Step; view: ViewCtx; applies: boolean; isCurrent: boolean;
  onToggle: () => void; onTally: (n: number) => void; onPage: () => void;
}) {
  const { pattern, progress } = view.project;
  if (step.kind === 'heading') return <li className="step-heading"><h3>{step.text}</h3></li>;
  if (step.kind === 'note') {
    return (
      <li className="step-note">
        <span className="note-mark" aria-hidden="true">i</span>
        <span><T view={view} text={step.text} /></span>
        <button className="page-link small" onClick={onPage} title="Show this page of the PDF">p.{step.page}</button>
      </li>
    );
  }
  const done = !!progress.done[step.id];
  const tally = progress.repeats[step.id] ?? 0;
  const target = step.kind === 'repeat' ? repeatTarget(resolved(step, pattern, progress.sizeIndex)) : undefined;
  const sizeLabel = pattern.sizes[progress.sizeIndex];
  return (
    <li id={`step-${step.id}`} className={['step', done && 'done', isCurrent && 'current', !applies && 'na'].filter(Boolean).join(' ')}>
      <button className="check" role="checkbox" aria-checked={done} onClick={(e) => { onToggle(); if (e.detail > 0) e.currentTarget.blur(); /* mouse click: let Space go back to "finish current step" */ }} disabled={!applies} aria-label={done ? 'Mark not done' : 'Mark done'}>
        {done && <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.5l2.6 2.6L11 4.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      </button>
      <div className="step-body" onClick={(e) => { if (applies && !(e.target as HTMLElement).closest('button, abbr')) onToggle(); }}>
        {isCurrent && <span className="here">You are here</span>}
        {step.label && <span className="label"><T view={view} text={step.label} /></span>}
        <span className="text">
          <T view={view} text={step.text} />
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


function classify(info: InfoBlock[]) {
  const about = info.filter((b) => ABOUT_RE.test(b.title) && !NEED_RE.test(b.title));
  const need = info.filter((b) => NEED_RE.test(b.title));
  const gauge = info.filter((b) => GAUGE_RE.test(b.title));
  const sizing = info.filter((b) => SIZE_RE.test(b.title) && !need.includes(b) && !gauge.includes(b));
  const other = info.filter((b) => !about.includes(b) && !need.includes(b) && !gauge.includes(b) && !sizing.includes(b));
  return { about, need, gauge, sizing, other };
}

function IntroPage({ view, onStart }: { view: ViewCtx; onStart: () => void }) {
  const { pattern } = view.project;
  const { about, other } = classify(pattern.info);
  const hasSize = (l: string) => segment(l, pattern.sizes.length).some((s) => s.kind === 'size');
  const prose = (b: InfoBlock) => b.lines.filter((l) => !(l.includes('\t') && hasSize(l)));
  const firstSection = pattern.sections[0];
  return (
    <div className="page">
      {about.length === 0 && other.length === 0 && <p className="muted">This PDF has no introduction text. See Sizing and Required Materials, or start knitting.</p>}
      {about.map((b, i) => (
        <section key={i} className="prose">
          {!/^about$/i.test(b.title) && <h3>{b.title}</h3>}
          {prose(b).flatMap((l) => l.split(/\n\n+/)).map((l, j) => <p key={j}><T view={view} text={l} /></p>)}
        </section>
      ))}
      {other.map((b, i) => {
        const lines = prose(b).filter((l) => !hasSize(l));
        if (!lines.length) return null;
        const pairs = /abbrev|glossary/i.test(b.title) ? lines.flatMap(abbreviationPairs) : [];
        return (
          <section key={i} className="prose">
            <h3>{b.title}</h3>
            {pairs.length >= lines.length ? (
              <dl className="abbr-list">{pairs.map(([k, v], j) => <div key={j}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            ) : lines.map((l, j) => <p key={j}><T view={view} text={l} /></p>)}
          </section>
        );
      })}
      {firstSection && <button className="btn primary" onClick={onStart}>Start knitting</button>}
    </div>
  );
}

function SizingPage({ view }: { view: ViewCtx }) {
  const { pattern, progress } = view.project;
  const { need, sizing, other } = classify(pattern.info);
  const hasSize = (l: string) => segment(l, pattern.sizes.length).some((s) => s.kind === 'size');
  const isTableRow = (l: string) => l.includes('\t') && hasSize(l);
  const rows = pattern.info.filter((b) => !need.includes(b)).flatMap((b) =>
    b.lines.filter((l) => isTableRow(l) || (hasSize(l) && (sizing.includes(b) || other.includes(b)))).map((l) => ({ b, l })));
  const notes = sizing.flatMap((b) => b.lines.filter((l) => !hasSize(l) && parseSizeList(l)?.length !== pattern.sizes.length));
  const captions = pattern.info.filter((b) => !sizing.includes(b)).flatMap((b) => b.lines.filter((l) => CAPTION_RE.test(l) && !l.includes('\t')));
  const fmt = (v: string) => (view.units ? applyUnits(v, view.units, { bare: true, order: view.order }) : v);

  // keep the chosen size's column visible when the table is wider than the screen
  const tableRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const wrap = tableRef.current;
    const cell = wrap?.querySelector<HTMLElement>('th.on');
    if (wrap && cell && wrap.scrollWidth > wrap.clientWidth) {
      wrap.scrollTo({ left: cell.offsetLeft - wrap.clientWidth / 2 + cell.offsetWidth / 2, behavior: 'smooth' });
    }
  }, [progress.sizeIndex]);

  if (pattern.sizes.length < 2 && !notes.length && !rows.length) return <div className="page"><p className="muted">This pattern comes in one size.</p></div>;
  return (
    <div className="page">
      {pattern.sizes.length > 1 && (
        <p className="size-summary">
          You’re making size <strong>{pattern.sizes[progress.sizeIndex]}</strong>
          <span className="muted"> · {pattern.sizes.length} sizes: {pattern.sizes.join(', ')}</span>
        </p>
      )}
      {captions.map((c, j) => <p key={`c${j}`} className="muted">{c.replace(/^my versions for inspiration \(size \w+\)\s*/i, '')}</p>)}
      {rows.length > 0 && (
        <div className="table-wrap" ref={tableRef}>
          <table className="size-table">
            <thead>
              <tr>
                <th>{view.units ? (view.units === 'metric' ? 'cm' : 'in') : ''}</th>
                {pattern.sizes.map((s, i) => <th key={i} className={i === progress.sizeIndex ? 'on' : ''}>{s}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ b, l }, r) => {
                const segs = segment(l, pattern.sizes.length);
                const first = segs.find((s) => s.kind === 'size')!;
                const prefix = segs.slice(0, segs.indexOf(first)).map((s) => s.text).join('').replace(/[\s:,;–—-]+$/, '').trim();
                return (
                  <tr key={r}>
                    <th scope="row">{prefix || b.title}</th>
                    {first.values!.map((v, i) => (
                      <td key={i} className={i === progress.sizeIndex ? 'on' : ''}>
                        {fmt(v).split(/\s*\/\s*/).map((part, k, arr) => (
                          <Fragment key={k}><span className="nowrap">{part}{k < arr.length - 1 ? ' /' : ''}</span>{k < arr.length - 1 ? ' ' : ''}</Fragment>
                        ))}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {notes.map((l, j) => <p key={j}><T view={view} text={l} /></p>)}
      {pattern.sizes.length > 1 && rows.length === 0 && notes.length === 0 && (
        <p className="muted">No measurement table was found in this PDF — open “View PDF” to check the schematic.</p>
      )}
    </div>
  );
}

/** A line in a materials block that is advice or a sub-heading, not something to gather. */
function isMaterialsProse(l: string, sizeCount: number) {
  if (/:$/.test(l.trim())) return true; // "Other yarn recommendations:"
  if (segment(l, sizeCount).some((x) => x.kind === 'size')) return false; // per-size amounts are items
  if (l.length < 70 && !/[.!?]\s+[A-Z]/.test(l)) return false; // "5 25mm / 1” buttons of any choice!!" is an item
  return /[.!?]\s+[A-Z]/.test(l) || /!!|:-\)|\b(?:feel free|you can|I would|for [A-Z][\w ]+:)/i.test(l) || l.length > 140;
}

const CAPTION_RE = /measurements? of|for inspiration|schematic/i;

function MaterialsPage({ view, onToggleNeed }: { view: ViewCtx; onToggleNeed: (key: string) => void }) {
  const { pattern, progress } = view.project;
  const { need, gauge } = classify(pattern.info);
  const n = pattern.sizes.length;
  return (
    <div className="page">
      {need.length === 0 && <p className="muted">No materials list was found in this PDF. Check the PDF or add them to “My notes”.</p>}
      {need.map((b) => {
        const lines = pickUnitLines(b.lines, view.units ?? 'metric');
        const items = lines.filter((l) => !isMaterialsProse(l, n)).flatMap(splitItems);
        const prose = lines.filter((l) => isMaterialsProse(l, n));
        return (
          <section key={b.title} className="need-group">
            <h3>{b.title}</h3>
            {items.length > 0 && (
              <ul className="needs">
                {items.map((item, i) => {
                  const key = `need:${b.title}:${i}:${item.slice(0, 24)}`;
                  const have = !!progress.done[key];
                  return (
                    <li key={key} className={have ? 'have' : ''}>
                      <label>
                        <input type="checkbox" checked={have} onChange={() => onToggleNeed(key)} />
                        <span className="need-text"><T view={view} text={item} /></span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
            {prose.map((l, j) => (/:$/.test(l.trim()) ? <h4 key={j}>{l.trim().replace(/:$/, '')}</h4> : <p key={j} className="need-note"><T view={view} text={l} /></p>))}
          </section>
        );
      })}
      {gauge.map((b, i) => (
        <section key={i} className="prose gauge">
          <h3>{b.title}</h3>
          {pickUnitLines(b.lines.filter((l) => !l.includes('\t') && !CAPTION_RE.test(l)), view.units ?? 'metric').map((l, j) => <p key={j}><T view={view} text={l} /></p>)}
        </section>
      ))}
    </div>
  );
}
