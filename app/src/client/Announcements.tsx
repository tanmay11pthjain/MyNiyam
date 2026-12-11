"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { AnnouncementCard } from "@/lib/today-types";

const EVERY_MS = 4000;

/**
 * The pathshala's announcements on the Sangh tab: wide (16:9) picture slides that roll on by themselves,
 * always forwards (after the last comes the first again, with no jump back). Swipe to move; a finger on
 * the slides pauses the rolling.
 */
export function Announcements({ items }: { items: AnnouncementCard[] }) {
  const n = items.length;
  // pos 0..n; slide n is a copy of the first, so the last slide rolls on into the first.
  const [pos, setPos] = useState(0);
  const [jump, setJump] = useState(false); // move without the animation (wrapping around)
  const [drag, setDrag] = useState(0);     // finger offset in px while swiping
  const held = useRef(false);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const swiped = useRef(false); // a swipe is not a tap on the slide's button

  const unseen = items.filter((a) => !a.seen).map((a) => a.id).join(",");
  useEffect(() => {
    if (unseen) void api("/api/announcements/seen", { body: { ids: unseen.split(",") } });
  }, [unseen]);

  /** One slide on. With reduced motion there is no glide, so the last slide goes straight to the first. */
  function forward() {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setJump(still);
    setPos((p) => (p + 1 >= n && still ? 0 : Math.min(p + 1, n)));
  }

  // Roll on every few seconds, while the page is in view and no finger is on the slides.
  useEffect(() => {
    if (n < 2) return;
    const t = window.setInterval(() => {
      if (!held.current && document.visibilityState === "visible") forward();
    }, EVERY_MS);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  // After the copy of the first slide comes into view, swap to the real first slide without moving.
  useEffect(() => {
    if (!jump) return;
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setJump(false)));
    return () => cancelAnimationFrame(r);
  }, [jump]);


  if (!n) return null;
  const at = pos % n;
  const slides = n > 1 ? [...items, items[0]] : items;

  function go(i: number) { setJump(false); setPos(i); }
  function prev() {
    if (pos > 0) { go(pos - 1); return; }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setJump(true); setPos(n - 1); return; }
    // From the first, roll back into the last: stand on the copy, then glide one back.
    setJump(true); setPos(n);
    requestAnimationFrame(() => requestAnimationFrame(() => { setJump(false); setPos(n - 1); }));
  }

  return (
    <section className="ann" aria-roledescription="carousel" aria-label="Announcements from your pathshala">
      <div className="ann-view">
        <div className={`ann-track${jump || drag ? " still" : ""}`}
          style={{ transform: `translateX(calc(${-pos * 100}% - ${pos * 12}px + ${drag}px))` }}
          onTransitionEnd={(e) => { if (e.target === e.currentTarget && pos === n && n > 1) { setJump(true); setPos(0); } }}
          onPointerDown={(e) => { if (n < 2) return; held.current = true; start.current = { x: e.clientX, y: e.clientY, moved: false }; }}
          onPointerMove={(e) => {
            const s = start.current;
            if (!s) return;
            const dx = e.clientX - s.x;
            if (!s.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - s.y)) s.moved = true;
            if (s.moved) setDrag(dx);
          }}
          onPointerUp={() => {
            const s = start.current;
            start.current = null; held.current = false;
            if (!s?.moved) return;
            swiped.current = true;
            window.setTimeout(() => { swiped.current = false; }, 0);
            const dx = drag;
            setDrag(0);
            if (dx < -40) forward(); else if (dx > 40) prev();
          }}
          onPointerCancel={() => { start.current = null; held.current = false; setDrag(0); }}
          onClickCapture={(e) => { if (swiped.current) e.preventDefault(); }}>
          {slides.map((a, i) => (
            <article key={i === n ? "copy" : a.id} className="ann-slide" aria-roledescription="slide" aria-hidden={i !== at && (i !== n || pos !== n) ? true : undefined}
              aria-label={`${(i % n) + 1} of ${n}`}>
              {a.imageUrl ? <img className="ann-img" src={a.imageUrl} alt="" draggable={false} loading={i && i !== n ? "lazy" : undefined} />
                : <div className="ann-img blank" aria-hidden="true">{a.title}</div>}
              <div className="ann-text">
                <p className="ann-title">{a.pinned && <span className="pill kesar">Pinned</span>} {a.title}</p>
                {a.body && <p className="ann-body">{a.body}</p>}
                {a.buttonUrl && <a className="btn btn-secondary ann-btn" href={a.buttonUrl} target="_blank" rel="noopener noreferrer" tabIndex={i === pos ? undefined : -1}>{a.buttonLabel}</a>}
              </div>
            </article>
          ))}
        </div>
      </div>
      {n > 1 && (
        <div className="ann-dots">
          {items.map((a, i) => <button key={a.id} type="button" aria-label={`Slide ${i + 1}`} aria-current={i === at || undefined} onClick={() => go(i)}><i className={i === at ? "on" : undefined} /></button>)}
        </div>
      )}
    </section>
  );
}
