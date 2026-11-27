import { useEffect, useRef, useState } from 'react';
import { openPdf } from '../lib/pdf';

interface Props { bytes: Uint8Array | undefined; page: number; pageCount: number; onPage: (n: number) => void; onClose: () => void }

/** Shows one page of the original PDF so you can check charts and photos. */
export function PdfPane({ bytes, page, pageCount, onPage, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<any>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    if (!bytes) return;
    openPdf(bytes).then((d) => { if (!cancelled) { docRef.current = d; render(); } else d.destroy(); }, (e) => setError(String(e)));
    return () => { cancelled = true; docRef.current?.destroy(); docRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bytes]);

  const taskRef = useRef<any>(null);
  async function render() {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!doc || !canvas || !wrap) return;
    const pg = await doc.getPage(Math.min(Math.max(1, page), doc.numPages));
    const base = pg.getViewport({ scale: 1 });
    const scale = ((wrap.clientWidth - 24) / base.width) * zoom;
    const dpr = window.devicePixelRatio || 1;
    const vp = pg.getViewport({ scale: scale * dpr });
    canvas.width = vp.width;
    canvas.height = vp.height;
    canvas.style.width = `${vp.width / dpr}px`;
    canvas.style.height = `${vp.height / dpr}px`;
    taskRef.current?.cancel();
    taskRef.current = pg.render({ canvasContext: canvas.getContext('2d')!, viewport: vp });
    try { await taskRef.current.promise; } catch { /* cancelled */ }
  }
  useEffect(() => { render(); }, [page, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <aside className="pdf-pane" aria-label="Original PDF">
      <div className="pdf-bar">
        <button className="btn ghost sm" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page">‹</button>
        <span className="muted">Page {page} of {pageCount}</span>
        <button className="btn ghost sm" onClick={() => onPage(page + 1)} disabled={page >= pageCount} aria-label="Next page">›</button>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Zoom out">−</button>
        <button className="btn ghost sm" onClick={() => setZoom((z) => Math.min(3, z + 0.25))} aria-label="Zoom in">+</button>
        <button className="btn ghost sm" onClick={onClose} aria-label="Close PDF">✕</button>
      </div>
      <div className="pdf-canvas" ref={wrapRef}>
        {!bytes ? <p className="muted pad">Original PDF not stored for this project.</p> : error ? <p className="pad">{error}</p> : <canvas ref={canvasRef} />}
      </div>
    </aside>
  );
}
