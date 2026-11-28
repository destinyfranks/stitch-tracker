import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { openPdf } from '../lib/pdf';

interface Props {
  bytes: Uint8Array | undefined;
  /** page to scroll to when opened */
  page: number;
  onClose: () => void;
}

/**
 * The original PDF in a side dialog (full screen on phones). All pages are laid
 * out in one scrolling column; each page is drawn only when it scrolls near view.
 */
export function PdfPane({ bytes, page, onClose }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const docRef = useRef<any>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]); // page sizes at scale 1
  const [width, setWidth] = useState(0); // available width for a page
  const [zoom, setZoom] = useState(1);
  const [current, setCurrent] = useState(page);
  const [error, setError] = useState<string>();

  // Load the document and every page's size (cheap), so the scroll column has the right height.
  useEffect(() => {
    let cancelled = false;
    if (!bytes) return;
    openPdf(bytes).then(async (doc) => {
      if (cancelled) { doc.destroy(); return; }
      docRef.current = doc;
      const s: { w: number; h: number }[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
        s.push({ w: vp.width, h: vp.height });
      }
      if (!cancelled) setSizes(s);
    }, (e) => setError(String(e?.message ?? e)));
    return () => { cancelled = true; docRef.current?.destroy(); docRef.current = null; };
  }, [bytes]);

  // Track the available width (dialog resizes with the window)
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth - 32));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scaleFor = (i: number) => (sizes[i] ? (Math.max(200, width) / sizes[i].w) * zoom : 1);

  // Jump to the requested page once the layout exists
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current || !sizes.length || !width) return;
    jumped.current = true;
    document.getElementById(`pdf-page-${page}`)?.scrollIntoView({ block: 'start' });
  }, [sizes, width, page]);

  // Which page is in view (for the "Page 3 of 12" label)
  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const mid = el.scrollTop + el.clientHeight / 3;
    let y = 16;
    for (let i = 0; i < sizes.length; i++) {
      y += sizes[i].h * scaleFor(i) + 16;
      if (y > mid) { setCurrent(i + 1); return; }
    }
  }, [sizes, width, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const goTo = (n: number) => document.getElementById(`pdf-page-${Math.min(Math.max(1, n), sizes.length)}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });

  // Zoom keeps your place: remember the page in view and return to it after re-layout
  const setZoomKeep = (z: number) => {
    const keep = current;
    setZoom(z);
    requestAnimationFrame(() => document.getElementById(`pdf-page-${keep}`)?.scrollIntoView({ block: 'start' }));
  };

  // Dialog behaviour: Esc closes, focus moves in and back, page behind doesn't scroll
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="pdf-layer">
      <div className="pdf-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="pdf-dialog" role="dialog" aria-modal="true" aria-label="Original PDF">
        <div className="pdf-bar">
          <strong className="pdf-title">Original PDF</strong>
          {sizes.length > 0 && (
            <span className="pdf-pager">
              <button className="text-btn" onClick={() => goTo(current - 1)} disabled={current <= 1} aria-label="Previous page">‹</button>
              <span className="small">Page {current} of {sizes.length}</span>
              <button className="text-btn" onClick={() => goTo(current + 1)} disabled={current >= sizes.length} aria-label="Next page">›</button>
            </span>
          )}
          <span className="spacer" />
          <button className="text-btn" onClick={() => setZoomKeep(Math.max(0.5, +(zoom - 0.25).toFixed(2)))} aria-label="Zoom out">−</button>
          <button className="text-btn small zoom-label" onClick={() => setZoomKeep(1)} title="Fit to width">{Math.round(zoom * 100)}%</button>
          <button className="text-btn" onClick={() => setZoomKeep(Math.min(3, +(zoom + 0.25).toFixed(2)))} aria-label="Zoom in">+</button>
          <button ref={closeRef} className="text-btn pdf-close" onClick={onClose} aria-label="Close PDF">✕</button>
        </div>
        <div className="pdf-scroll" ref={scrollRef} onScroll={onScroll}>
          {!bytes && <p className="muted pad">The original PDF isn’t stored for this project.</p>}
          {error && <p className="pad error">{error}</p>}
          {bytes && !error && !sizes.length && <p className="muted pad">Loading PDF…</p>}
          {sizes.map((sz, i) => (
            <PdfPageView key={i} doc={docRef} index={i + 1} width={sz.w * scaleFor(i)} height={sz.h * scaleFor(i)} scale={scaleFor(i)} root={scrollRef} />
          ))}
        </div>
      </aside>
    </div>
  );
}

function PdfPageView({ doc, index, width, height, scale, root }: {
  doc: React.MutableRefObject<any>; index: number; width: number; height: number; scale: number; root: React.RefObject<HTMLDivElement>;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  // draw only pages near the viewport
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { root: root.current, rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    if (!visible || !doc.current) return;
    let task: any;
    let cancelled = false;
    (async () => {
      const pg = await doc.current.getPage(index);
      if (cancelled) return;
      const dpr = window.devicePixelRatio || 1;
      const vp = pg.getViewport({ scale: scale * dpr });
      const canvas = canvasRef.current!;
      canvas.width = vp.width;
      canvas.height = vp.height;
      task = pg.render({ canvasContext: canvas.getContext('2d')!, viewport: vp });
      try { await task.promise; } catch { /* cancelled */ }
    })();
    return () => { cancelled = true; task?.cancel(); };
  }, [visible, scale, index, doc]);

  return (
    <div id={`pdf-page-${index}`} ref={boxRef} className="pdf-page" style={{ width, height }}>
      {visible && <canvas ref={canvasRef} style={{ width, height }} aria-label={`Page ${index}`} />}
    </div>
  );
}
