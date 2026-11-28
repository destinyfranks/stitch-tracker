import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InfoBlock, Project, Section, Step, StepKind } from '../lib/types';
import { SizeText } from './SizeText';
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
  const glossary = useMemo(() => buildGlossary(pattern.info), [pattern.info]);
  const allText = useMemo(() => [...pattern.info.flatMap((b) => b.lines), ...pattern.sections.flatMap((s) => s.steps.map((st) => st.text))], [pattern]);
  const showUnits = useMemo(() => hasBothSystems(allText), [allText]);
  const order = useMemo(() => pairOrder(allText), [allText]);
  const units: Units | undefined = showUnits ? progress.units ?? 'metric' : undefined;

  const update = useCallback(
    (fn: (p: Project) => Project) => onChange(fn(structuredClone(project))),
    [project, onChange],
  );
  const setProgress = (patch: Partial<Project['progress']>) => update((p) => ({ ...p, progress: { ...p.progress, ...patch } }));
  const toggle = (id: string, value?: boolean) =>
    update((p) => { p.progress.done[id] = value ?? !p.progress.done[id]; return p; });
  const editPattern = (fn: (pat: Project['pattern']) => void) => update((p) => { fn(p.pattern); return p; });

  // The whole pattern is one scrolling page; the nav jumps to a part and follows along.
  const blockIds = useMemo(() => [INFO, SIZING, MATERIALS, ...pattern.sections.map((s) => s.id), NOTES], [pattern.sections]);
  const [active, setActive] = useState<string>(INFO);
  const jumpingTo = useRef<string | null>(null);
  const jumpTimer = useRef<number>();
  const releaseJump = (delay: number) => {
    window.clearTimeout(jumpTimer.current);
    jumpTimer.current = window.setTimeout(() => { jumpingTo.current = null; }, delay);
  };
  const jump = (id: string, smooth = true) => {
    const el = document.getElementById(`blk-${id}`);
    if (!el) return;
    jumpingTo.current = id;
    setActive(id);
    // long jumps go straight there; short ones glide
    const far = Math.abs(el.getBoundingClientRect().top) > window.innerHeight * 3;
    el.scrollIntoView({ behavior: smooth && !far ? 'smooth' : 'auto', block: 'start' });
    releaseJump(250); // extended while the scroll is still moving (see onScroll)
  };

  // scroll spy: the part whose top has passed the upper third of the screen is "active"
  useEffect(() => {
    const onScroll = () => {
      // while a jump is scrolling, keep its target highlighted until the movement stops
      if (jumpingTo.current) { releaseJump(150); return; }
      const line = window.innerHeight * 0.3;
      let cur = blockIds[0];
      for (const id of blockIds) {
        const el = document.getElementById(`blk-${id}`);
        if (el && el.getBoundingClientRect().top <= line) cur = id;
      }
      // at the very bottom, the last part is active even if it's short
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = blockIds[blockIds.length - 1];
      setActive(cur);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [blockIds]);

  // remember where you were, and return there when the pattern is reopened
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const saved = progress.activeSection;
    if (saved && saved !== INFO && blockIds.includes(saved)) requestAnimationFrame(() => jump(saved, false));
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!restored.current || active === progress.activeSection) return;
    const t = window.setTimeout(() => setProgress({ activeSection: active }), 800);
    return () => window.clearTimeout(t);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  // on phones the nav is a pinned strip of tabs: keep the active one visible in it
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!nav || !tab || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollTo({ left: tab.offsetLeft - 16, behavior: 'smooth' });
  }, [active]);

  // The step to do next: the first open step in the first unfinished section
  const firstOpen = pattern.sections.find((s) => sectionStats(s, pattern, progress).pct < 1) ?? pattern.sections[0];
  const current = firstOpen ? nextStep(firstOpen, pattern, progress) : undefined;

  // Keyboard: space/enter = finish the next step
  const stateRef = useRef({ current });
  stateRef.current = { current };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || (e.target as HTMLElement).closest('input, textarea, select, button, summary')) return;
      const { current } = stateRef.current;
      if ((e.key === ' ' || e.key === 'Enter') && current) { e.preventDefault(); toggle(current.id, true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // after checking a step off, keep the next one in view
  const prevCurrent = useRef(current?.id);
  useEffect(() => {
    if (prevCurrent.current && current && prevCurrent.current !== current.id) {
      document.getElementById(`step-${current.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    prevCurrent.current = current?.id;
  }, [current?.id]);

  const openPage = (n: number) => { setPdfPage(Math.min(Math.max(1, n), pattern.pageCount)); setShowPdf(true); };
  const closePdf = useCallback(() => setShowPdf(false), []);
  const activeSection = pattern.sections.find((s) => s.id === active);
  const viewPdf = () => openPage(activeSection?.steps[0]?.page ?? current?.page ?? 1);
  const menuRef = useRef<HTMLDetailsElement>(null);
  // close the ••• menu when tapping anywhere else
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (menuRef.current?.open && !menuRef.current.contains(e.target as Node)) menuRef.current.removeAttribute('open'); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  const view: ViewCtx = { project, glossary, units, order };
  const inInstructions = !!activeSection;

  const renderSection = (section: Section) => (
    <section key={section.id} id={`blk-${section.id}`} className="block" aria-labelledby={`h-${section.id}`}>
      <div className="block-head">
        {editing ? (
          <input className="section-input" value={section.title} aria-label="Section title" onChange={(e) => editPattern((p) => { p.sections.find((s) => s.id === section.id)!.title = e.target.value; })} />
        ) : (
          <h2 id={`h-${section.id}`}>{section.title}</h2>
        )}
        {editing ? (
          <button className="text-btn danger" onClick={() => {
            if (!confirm(`Delete section “${section.title}”?`)) return;
            update((p) => { p.pattern.sections = p.pattern.sections.filter((s) => s.id !== section.id); return p; });
          }}>Delete section</button>
        ) : (
          <span className="muted small">{(() => { const st = sectionStats(section, pattern, progress); return `${st.done} of ${st.total} steps done`; })()}</span>
        )}
      </div>
      <div className="panel">
        <ol className="steps">
          {section.steps.map((step, i) => {
            const applies = stepApplies(step, pattern.sizes, progress.sizeIndex);
            if (!applies && !editing) return null; // steps for other sizes are hidden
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
              return next ? <button className="btn primary sm" onClick={() => jump(next.id)}>Continue to {next.title}</button> : <span>That’s the whole pattern. 🎉</span>;
            })()}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div className="project">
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
            <button className="text-btn wide-only" onClick={viewPdf}>View PDF</button>
            <button className={'text-btn wide-only' + (editing ? ' on' : '')} onClick={() => setEditing((v) => !v)} aria-pressed={editing}>{editing ? 'Done editing' : 'Edit'}</button>
            <details className="menu" ref={menuRef}>
              <summary className="text-btn" aria-label="More actions">•••</summary>
              {/* every choice closes the menu; on phones View PDF and Edit live here too */}
              <div className="menu-pop" onClick={() => menuRef.current?.removeAttribute('open')}>
                <button className="narrow-only" onClick={viewPdf}>View PDF</button>
                <button className="narrow-only" onClick={() => setEditing((v) => !v)}>{editing ? 'Done editing' : 'Edit'}</button>
                {pdf && <button onClick={() => { if (confirm('Re-read the PDF with the latest version of the reader? Your size and notes are kept, but checkmarks, counters and edits are reset.')) onReparse(); }}>Re-read PDF</button>}
                <button onClick={() => { if (confirm('Clear all checkmarks, counters and tallies for this project?')) setProgress({ done: {}, counters: {}, repeats: {} }); }}>Reset progress</button>
              </div>
            </details>
          </div>
        </div>
        <p className="lede">{pattern.sizes.length > 1 ? 'Select a size to tailor instructions to you.' : 'One size — follow along step by step.'}</p>
        {editing && pattern.sizes.length > 1 && <SizeTags sizes={pattern.sizes} selected={progress.sizeIndex} onSelect={(i) => setProgress({ sizeIndex: i })} />}
      </div>

      <div className="project-body">
        <nav className="sidebar" aria-label="Jump to" ref={navRef}>
          {[INFO, SIZING, MATERIALS].map((id) => (
            <button key={id} className={'nav-item' + (active === id ? ' active' : '')} aria-current={active === id ? 'true' : undefined} onClick={() => jump(id)}>
              {PAGES[id]}
            </button>
          ))}
          <button className={'nav-item nav-group' + (inInstructions ? ' active' : '')} onClick={() => firstOpen && jump(firstOpen.id)}>Instructions</button>
          <ul className="nav-sections">
            {pattern.sections.map((s) => {
              const st = sectionStats(s, pattern, progress);
              return (
                <li key={s.id}>
                  <button className={'nav-sub' + (active === s.id ? ' active' : '')} aria-current={active === s.id ? 'true' : undefined} onClick={() => jump(s.id)}>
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
          <button className={'nav-item' + (active === NOTES ? ' active' : '')} aria-current={active === NOTES ? 'true' : undefined} onClick={() => jump(NOTES)}>My notes</button>
        </nav>

        <main className="main">
          <div className="controls">
            {units && (
              <div className="seg" role="group" aria-label="Units">
                <button className={units === 'metric' ? 'on' : ''} aria-pressed={units === 'metric'} onClick={() => setProgress({ units: 'metric' })}><span className="long">Centimeters</span><span className="short" aria-hidden="true">CM</span></button>
                <button className={units === 'imperial' ? 'on' : ''} aria-pressed={units === 'imperial'} onClick={() => setProgress({ units: 'imperial' })}><span className="long">Inches</span><span className="short" aria-hidden="true">IN</span></button>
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

          <section id={`blk-${INFO}`} className="block" aria-labelledby="h-intro">
            <div className="block-head"><h2 id="h-intro">Introduction</h2></div>
            <div className="panel"><IntroPage view={view} onStart={() => firstOpen && jump(firstOpen.id)} /></div>
          </section>
          <section id={`blk-${SIZING}`} className="block" aria-labelledby="h-sizing">
            <div className="block-head"><h2 id="h-sizing">Sizing</h2></div>
            <div className="panel"><SizingPage view={view} onSize={(i) => setProgress({ sizeIndex: i })} /></div>
          </section>
          <section id={`blk-${MATERIALS}`} className="block" aria-labelledby="h-materials">
            <div className="block-head"><h2 id="h-materials">Required Materials</h2></div>
            <div className="panel"><MaterialsPage view={view} onToggleNeed={(key) => toggle(key)} /></div>
          </section>
          {pattern.sections.map(renderSection)}
          <section id={`blk-${NOTES}`} className="block" aria-labelledby="h-notes">
            <div className="block-head"><h2 id="h-notes">My notes</h2></div>
            <div className="panel">
              <textarea className="notes" value={progress.notes} onChange={(e) => setProgress({ notes: e.target.value })} placeholder="Modifications, yarn dye lot, where you left off…" rows={10} aria-label="My notes" />
            </div>
          </section>
        </main>
      </div>
      {showPdf && <PdfPane bytes={pdf} page={pdfPage} onClose={closePdf} />}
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

/** The pattern's sizes as tags; the one you're making is highlighted. Click a tag to choose it. */
function SizeTags({ sizes, selected, onSelect }: { sizes: string[]; selected: number; onSelect: (i: number) => void }) {
  return (
    <div className="size-tags">
      <span className="small muted">Sizes</span>
      <div className="tags" role="radiogroup" aria-label="Size">
        {sizes.map((s, i) => (
          <button key={i} role="radio" aria-checked={i === selected} className={'tag' + (i === selected ? ' on' : '')} onClick={() => onSelect(i)}>
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepItem({ step, view, applies, isCurrent, onToggle, onTally, onPage }: {
  step: Step; view: ViewCtx; applies: boolean; isCurrent: boolean;
  onToggle: () => void; onTally: (n: number) => void; onPage: () => void;
}) {
  const { pattern, progress } = view.project;
  if (step.kind === 'heading') return <li className="step-heading"><h3>{step.text}</h3></li>;
  if (step.kind === 'text') return <li className="step-text"><p><T view={view} text={step.text} /></p></li>;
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
          <option value="text">Text (not a step)</option>
          <option value="note">Note</option>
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

function SizingPage({ view, onSize }: { view: ViewCtx; onSize: (i: number) => void }) {
  const { pattern, progress } = view.project;
  const { need, sizing, other } = classify(pattern.info);
  const hasSize = (l: string) => segment(l, pattern.sizes.length).some((s) => s.kind === 'size');
  const isTableRow = (l: string) => l.includes('\t') && hasSize(l);
  const rows = pattern.info.filter((b) => !need.includes(b)).flatMap((b) =>
    b.lines.filter((l) => isTableRow(l) || (hasSize(l) && (sizing.includes(b) || other.includes(b)))).map((l) => ({ b, l })));
  const notes = sizing.flatMap((b) => b.lines.filter((l) => !hasSize(l) && parseSizeList(l)?.length !== pattern.sizes.length));
  const captions = pattern.info.filter((b) => !sizing.includes(b)).flatMap((b) => b.lines.filter((l) => CAPTION_RE.test(l) && !l.includes('\t')));
  const fmt = (v: string) => (view.units ? applyUnits(v, view.units, { bare: true, order: view.order }) : v);
  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const colClass = (i: number) => [i === progress.sizeIndex && 'on', i === hoverCol && 'col-hover'].filter(Boolean).join(' ');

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
          <span className="muted"> · click a size in the table to switch</span>
        </p>
      )}
      {captions.map((c, j) => <p key={`c${j}`} className="muted">{c.replace(/^my versions for inspiration \(size \w+\)\s*/i, '')}</p>)}
      {rows.length > 0 && (
        <div className="table-wrap" ref={tableRef}>
          <table className="size-table">
            <thead>
              <tr>
                <th>{view.units ? (view.units === 'metric' ? 'cm' : 'in') : ''}</th>
                {pattern.sizes.map((s, i) => (
                  <th key={i} className={colClass(i)} onMouseEnter={() => setHoverCol(i)} onMouseLeave={() => setHoverCol(null)}>
                    <button className="size-pick" onClick={() => onSize(i)} aria-pressed={i === progress.sizeIndex} aria-label={`Choose size ${s}`}>{s}</button>
                  </th>
                ))}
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
                      <td key={i} className={'pickable ' + colClass(i)} onClick={() => onSize(i)} onMouseEnter={() => setHoverCol(i)} onMouseLeave={() => setHoverCol(null)}>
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
