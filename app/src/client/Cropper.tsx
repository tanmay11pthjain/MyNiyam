"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useBack } from "./back";

// Photo cropping before upload: the picked picture fills a frame (a circle for profile photos, a square
// for logos, 16:9 for announcements); drag to move it, pinch or use the slider to zoom, then "Use photo".
// The result is a JPEG of exactly the framed part, `size` px on its long side.

export type CropOptions = { aspect: number; size: number; round?: boolean; title?: string };
type Job = { file: File; opts: CropOptions; resolve: (b: Blob | null) => void };

/** `crop(file, options)` opens the cropper and resolves with the cropped JPEG, or null if cancelled.
 *  Render `cropper` somewhere in the page. */
export function useCropper(): { crop: (file: File, opts: CropOptions) => Promise<Blob | null>; cropper: ReactNode } {
  const [job, setJob] = useState<Job | null>(null);
  const crop = useCallback((file: File, opts: CropOptions) => new Promise<Blob | null>((resolve) => setJob({ file, opts, resolve })), []);
  const done = (b: Blob | null) => { job?.resolve(b); setJob(null); };
  return { crop, cropper: job ? <CropDialog key={job.file.name + job.file.lastModified} file={job.file} opts={job.opts} onDone={done} /> : null };
}

const MAX_ZOOM = 4;

function CropDialog({ file, opts, onDone }: { file: File; opts: CropOptions; onDone: (b: Blob | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  // zoom 1 = the picture just covers the frame; x, y = the picture's centre offset from the frame's centre (frame px)
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [w, setW] = useState(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const result = useRef<Blob | null>(null);

  useEffect(() => { ref.current?.showModal(); }, []);
  useBack(() => ref.current?.close());
  useEffect(() => {
    let live = true;
    createImageBitmap(file).then((b) => { if (live) setImg(b); else b.close(); }).catch(() => { if (live) setBad(true); });
    return () => { live = false; };
  }, [file]);
  useEffect(() => () => img?.close(), [img]);

  // The frame's width follows the screen.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const h = w / opts.aspect;

  /** Keeps the picture covering the whole frame. */
  const clamp = useCallback((v: { zoom: number; x: number; y: number }) => {
    if (!img || !w) return v;
    const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
    const s = Math.max(w / img.width, h / img.height) * zoom;
    const mx = Math.max(0, (img.width * s - w) / 2), my = Math.max(0, (img.height * s - h) / 2);
    return { zoom, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
  }, [img, w, h]);

  // Draw the framed view.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !img || !w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    const s = Math.max(w / img.width, h / img.height) * view.zoom;
    ctx.drawImage(img, w / 2 + view.x - (img.width * s) / 2, h / 2 + view.y - (img.height * s) / 2, img.width * s, img.height * s);
  }, [img, w, h, view]);

  function onDown(e: React.PointerEvent) {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
    }
  }
  function onMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const zoom = pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.current.dist));
      setView((v) => clamp({ ...v, zoom }));
    } else if (pointers.current.size === 1) {
      setView((v) => clamp({ ...v, x: v.x + now.x - prev.x, y: v.y + now.y - prev.y }));
    }
  }
  function onUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  async function use() {
    if (!img || !w) return;
    setBusy(true);
    const s = Math.max(w / img.width, h / img.height) * view.zoom;
    // The framed part, in the picture's own pixels.
    const sw = w / s, sh = h / s;
    const sx = img.width / 2 - view.x / s - sw / 2, sy = img.height / 2 - view.y / s - sh / 2;
    const scale = Math.min(1, opts.size / Math.max(sw, sh)); // never blow a small picture up
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(sw * scale));
    out.height = Math.max(1, Math.round(sh * scale));
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#fff"; // transparent PNG logos become white, not black
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, out.width, out.height);
    result.current = await new Promise<Blob | null>((r) => out.toBlob(r, "image/jpeg", 0.88));
    setBusy(false);
    ref.current?.close();
  }

  return (
    // Escape closes only the cropper, not a sheet it was opened from.
    <dialog ref={ref} className="crop-dlg" aria-labelledby="crop-h" onClose={() => onDone(result.current)} onKeyDown={(e) => e.stopPropagation()}>
      <div className="crop-head">
        <div>
          <h2 id="crop-h">{opts.title ?? "Adjust the photo"}</h2>
          <p className="hint">Drag to move. Pinch or use the slider to zoom.</p>
        </div>
        <button type="button" className="crop-x" aria-label="Cancel" onClick={() => ref.current?.close()}>×</button>
      </div>
      {bad ? (
        <p className="msg err" role="alert">This picture can&apos;t be opened. Try another photo.</p>
      ) : (
        <>
          <div ref={frame} className={`crop-frame${opts.round ? " round" : ""}`} style={{ aspectRatio: String(opts.aspect) }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            onWheel={(e) => setView((v) => clamp({ ...v, zoom: v.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08) }))}>
            {!img && <div className="skel" style={{ position: "absolute", inset: 0 }} aria-busy="true" />}
            <canvas ref={canvas} style={{ width: "100%", height: "100%" }} aria-label="Photo to crop" role="img" />
            <i className="crop-mask" aria-hidden="true" />
          </div>
          <label className="crop-zoom">
            <span aria-hidden="true">−</span>
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={view.zoom} aria-label="Zoom"
              onChange={(e) => setView((v) => clamp({ ...v, zoom: Number(e.target.value) }))} />
            <span aria-hidden="true">+</span>
          </label>
        </>
      )}
      <div className="crop-actions">
        <button type="button" className="btn btn-secondary" onClick={() => ref.current?.close()}>Cancel</button>
        <button type="button" className="btn btn-primary" disabled={!img || busy} aria-busy={busy || undefined} onClick={() => void use()}>
          {busy && <span className="spinner" aria-hidden="true" />}Use photo
        </button>
      </div>
    </dialog>
  );
}
