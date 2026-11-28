import { useRef } from 'react';
import type { Project } from '../lib/types';
import { overallStats } from '../lib/progress';

interface Props {
  projects: Project[];
  onUpload: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onImportBackup: (file: File) => void;
}

export function Library({ projects, onUpload, onOpen, onDelete, onImportBackup }: Props) {
  const backup = useRef<HTMLInputElement>(null);

  return (
    <main className="library">
      <div className="library-head">
        <h2 className="section-title">Your projects</h2>
        <button className="text-btn" onClick={() => backup.current?.click()}>Restore backup</button>
        <input ref={backup} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImportBackup(f); e.target.value = ''; }} />
      </div>

      {projects.length === 0 ? (
        <div className="empty">
          <p><strong>No patterns yet.</strong></p>
          <p className="muted">
            Use <button className="link" onClick={onUpload}>Upload pattern</button> (or drop a PDF anywhere on this page).
            Pattern Interpreter reads the sizes, materials and every row, and builds a checklist you can follow one size at a time.
          </p>
        </div>
      ) : (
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
      )}
    </main>
  );
}
