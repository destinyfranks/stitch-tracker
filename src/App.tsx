import { useCallback, useEffect, useRef, useState } from 'react';
import { Library } from './components/Library';
import { ProjectView } from './components/ProjectView';
import { deleteProject, getPdf, listProjects, savePdf, saveProject } from './lib/storage';
import { defaultProgress } from './lib/progress';
import { uid } from './lib/parse';
import type { Project } from './lib/types';

declare global {
  interface Window {
    /** Provided by the Electron preload script; undefined on the web. */
    desktop?: { onOpenFile: (cb: (name: string, bytes: Uint8Array) => void) => void; platform: string };
  }
}

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [openId, setOpenId] = useState<string | null>(() => new URLSearchParams(location.hash.slice(1)).get('p'));
  const [pdf, setPdf] = useState<Uint8Array>();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // Light / dark: remembered on this device, otherwise follows the system setting
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#2a2622' : '#e7e3d9');
    try { localStorage.setItem('theme', theme); } catch { /* storage unavailable */ }
  }, [theme]);

  // Drop a PDF anywhere on the page to upload it
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(true); } };
    const leave = (e: DragEvent) => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragging(false); } };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      onFilesRef.current([...(e.dataTransfer?.files ?? [])].filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)));
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  useEffect(() => { listProjects().then(setProjects); }, []);
  useEffect(() => {
    location.hash = openId ? `p=${openId}` : '';
    setPdf(undefined);
    if (openId) getPdf(openId).then(setPdf);
  }, [openId]);
  useEffect(() => {
    const onHash = () => setOpenId(new URLSearchParams(location.hash.slice(1)).get('p'));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const importPdf = useCallback(async (name: string, bytes: Uint8Array) => {
    setError(null);
    setBusy(`Reading ${name}…`);
    try {
      const { patternFromPdf } = await import('./lib/pdf'); // pdf.js loads on demand
      const pattern = await patternFromPdf(bytes, name);
      const project: Project = { id: uid('p'), pattern, progress: defaultProgress(pattern), createdAt: Date.now(), updatedAt: Date.now() };
      await saveProject(project);
      await savePdf(project.id, bytes);
      setProjects(await listProjects());
      setOpenId(project.id);
    } catch (e: any) {
      console.error(e);
      setError(`Couldn't read “${name}”: ${e?.message ?? e}`);
    } finally {
      setBusy(null);
    }
  }, []);

  const onFiles = async (files: File[]) => {
    if (!files.length) { setError('Please choose a PDF file.'); return; }
    for (const f of files) await importPdf(f.name, new Uint8Array(await f.arrayBuffer()));
  };
  const onFilesRef = useRef(onFiles);
  onFilesRef.current = onFiles;

  useEffect(() => { window.desktop?.onOpenFile((name, bytes) => importPdf(name, bytes)); }, [importPdf]);

  // Save edits shortly after they happen (notes typing etc.)
  const saveTimer = useRef<number>();
  const onChange = (p: Project) => {
    setProjects((ps) => ps.map((x) => (x.id === p.id ? { ...p, updatedAt: Date.now() } : x)));
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => saveProject(p), 250);
  };

  async function reparse() {
    if (!project || !pdf) return;
    try {
      const { patternFromPdf } = await import('./lib/pdf');
      const pattern = await patternFromPdf(pdf, project.pattern.fileName);
      const fresh = defaultProgress(pattern);
      const next: Project = {
        ...project,
        pattern,
        progress: { ...fresh, sizeIndex: Math.min(project.progress.sizeIndex, pattern.sizes.length - 1), focusSize: project.progress.focusSize, notes: project.progress.notes },
      };
      await saveProject(next);
      setProjects(await listProjects());
    } catch (e: any) {
      alert(`Couldn't re-read the PDF: ${e?.message ?? e}`);
    }
  }

  async function importBackup(file: File) {
    try {
      const data = JSON.parse(await file.text());
      if (data?.app !== 'stitch-tracker' || !data.project?.pattern) throw new Error('Not a Stitch Tracker backup file.');
      const project: Project = { ...data.project, id: data.project.id ?? uid('p') };
      await saveProject(project);
      setProjects(await listProjects());
      setOpenId(project.id);
    } catch (e: any) {
      setError(e.message);
    }
  }

  const project = projects.find((p) => p.id === openId);

  return (
    <div className="app">
      <header className="site-head">
        <div className="site-head-inner">
          <div>
            <h1><a href="#" onClick={(e) => { e.preventDefault(); setOpenId(null); }}>Pattern Interpreter</a></h1>
            <p>Anything you upload is private to you.</p>
          </div>
          <div className="site-actions">
            <div className="seg theme-toggle" role="group" aria-label="Color theme">
              <button className={theme === 'light' ? 'on' : ''} aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                Light
              </button>
              <button className={theme === 'dark' ? 'on' : ''} aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5 9.6A5.8 5.8 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
                Dark
              </button>
            </div>
            <button className="btn primary upload" onClick={() => fileInput.current?.click()} disabled={!!busy}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 11V2.5M4.5 6 8 2.5 11.5 6M2.5 11.5v1.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-1.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {busy ? 'Reading…' : 'Upload pattern'}
            </button>
            <input ref={fileInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
          </div>
        </div>
      </header>
      <div className="wrap">
        {(busy || error) && (
          <div className={'status' + (error ? ' error' : '')} role={error ? 'alert' : 'status'}>
            {busy ?? error}
            {error && <button className="text-btn" onClick={() => setError(null)} aria-label="Dismiss">✕</button>}
          </div>
        )}
        {project ? (
          <ProjectView project={project} pdf={pdf} onChange={onChange} onBack={() => setOpenId(null)} onReparse={reparse} />
        ) : (
          <Library
            projects={projects}
            onUpload={() => fileInput.current?.click()}
            onOpen={setOpenId}
            onDelete={async (id) => { await deleteProject(id); setProjects(await listProjects()); }}
            onImportBackup={importBackup}
          />
        )}
      </div>
      {dragging && <div className="drop-overlay" aria-hidden="true"><div>Drop your pattern PDF to upload it</div></div>}
    </div>
  );
}

function initialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch { /* storage unavailable */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
