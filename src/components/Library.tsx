import { useRef, useState } from 'react';
import type { Project } from '../lib/types';
import { overallStats } from '../lib/progress';

interface Props {
  projects: Project[];
  busy: string | null;
  error: string | null;
  onFiles: (files: File[]) => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onImportBackup: (file: File) => void;
}

export function Library({ projects, busy, error, onFiles, onOpen, onDelete, onImportBackup }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const backup = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  return (
    <main className="library">
      <section
        className={'drop' + (drag ? ' drag' : '')}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          onFiles([...e.dataTransfer.files].filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)));
        }}
      >
        <YarnIcon />
        <h2>Add a pattern</h2>
        <p className="muted">Drop a knitting pattern PDF here. Pattern Interpreter reads the sizes, materials and every row, and builds a checklist you can follow one size at a time.</p>
        <div className="row-gap">
          <button className="btn primary" onClick={() => input.current?.click()} disabled={!!busy}>
            {busy ? 'Reading pattern…' : 'Choose PDF'}
          </button>
          <button className="btn" onClick={() => backup.current?.click()} style={{ background: "var(--bg)" }}>Restore backup</button>
        </div>
        <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <input ref={backup} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImportBackup(f); e.target.value = ''; }} />
        {busy && <p className="muted small">{busy}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      {projects.length > 0 && (
        <section>
          <h2 className="section-title">Your projects</h2>
          <ul className="cards">
            {projects.map((p) => {
              const st = overallStats(p.pattern, p.progress);
              return (
                <li key={p.id} className="card">
                  <button className="card-main" onClick={() => onOpen(p.id)}>
                    <span className="card-title">{p.pattern.title}</span>
                    {p.pattern.designer && <span className="muted small">by {p.pattern.designer}</span>}
                    <span className="small">
                      Size <strong>{p.pattern.sizes[p.progress.sizeIndex]}</strong> · {p.pattern.sections.length} {p.pattern.sections.length === 1 ? 'section' : 'sections'}
                    </span>
                    <span className="bar" aria-label={`${Math.round(st.pct * 100)}% complete`}>
                      <span style={{ width: `${st.pct * 100}%` }} />
                    </span>
                    <span className="muted small">{st.done} of {st.total} steps · {Math.round(st.pct * 100)}%</span>
                  </button>
                  <button
                    className="text-btn card-del"
                    onClick={() => { if (confirm(`Delete “${p.pattern.title}” and its progress?`)) onDelete(p.id); }}
                    aria-label={`Delete ${p.pattern.title}`}
                  >
                    Delete
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}

function YarnIcon() {
  return (
    <svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true" className="yarn">
      <circle cx="30" cy="32" r="20" fill="none" stroke="var(--ink)" strokeWidth="2.5" />
      <path d="M14 24c10 2 22 10 30 24M12 34c10 0 22 6 26 16M20 15c6 6 18 18 28 22M32 12c2 8 10 18 18 22" fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
      <path d="M49 40c6 4 8 10 4 14" fill="none" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
