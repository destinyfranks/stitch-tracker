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
          <h1><a href="#" onClick={(e) => { e.preventDefault(); setOpenId(null); }}>Pattern Interpreter</a></h1>
          <p>Anything you upload is private to you.</p>
        </div>
      </header>
      <div className="wrap">
        {project ? (
          <ProjectView project={project} pdf={pdf} onChange={onChange} onBack={() => setOpenId(null)} onReparse={reparse} />
        ) : (
          <Library
            projects={projects}
            busy={busy}
            error={error}
            onFiles={onFiles}
            onOpen={setOpenId}
            onDelete={async (id) => { await deleteProject(id); setProjects(await listProjects()); }}
            onImportBackup={importBackup}
          />
        )}
      </div>
    </div>
  );
}
