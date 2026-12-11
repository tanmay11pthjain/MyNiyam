"use client";
import { useState } from "react";
import { NiyamIcon } from "./admin/icons";
import type { DayNiyam, LogInput } from "@/lib/today-types";

export type LogPatch = Pick<LogInput, "done" | "value" | "choice">;

/** What the card shows right after a tap, before the server answers. */
export function applyPatch(n: DayNiyam, p: LogPatch): DayNiyam {
  if (n.type === "yesno") return { ...n, done: p.done !== false };
  if (n.type === "choice" || n.type === "multi") return { ...n, choice: p.choice || null, done: !!p.choice };
  const value = p.value ?? 0;
  return { ...n, value, done: value > 0 };
}

const Tick = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

/** A "pick many" niyam: the ticked option values, in the niyam's own order. */
export const pickedOf = (n: DayNiyam) => new Set((n.choice ?? "").split(",").filter(Boolean));
function toggled(n: DayNiyam, value: string): string | null {
  const picked = pickedOf(n);
  if (picked.has(value)) picked.delete(value); else picked.add(value);
  return n.options.filter((o) => picked.has(o.value)).map((o) => o.value).join(",") || null;
}

/**
 * One niyam. Yes/no: the whole card is the button. Count: a counter with no upper limit, done from the first +1.
 * Minutes: +5 at a time, done from the first minutes. Choice: tap to open the options. Pick many: every option is a box
 * on the card, tick any number. `locked` shows the day as read-only; `faded` also greys it out (closed days in History).
 */
export function NiyamCard({ n, locked, faded, onLog }: { n: DayNiyam; locked: boolean; faded?: boolean; onLog: (p: LogPatch) => void }) {
  const [open, setOpen] = useState(false);
  const unit = n.type === "duration" ? " min" : "";
  const step = n.type === "duration" ? 5 : 1;
  const names = (
    <>
      <span className="nc-name">{n.name}</span>
      {n.nameHi && <span className="nc-hi hi" lang="hi">{n.nameHi}</span>}
      {n.time && <span className="nc-time">{n.time}</span>}
    </>
  );
  return (
    <article className={`ncard${n.done ? " done" : ""}${faded ? " faded" : ""}`}>
      {n.type === "yesno" ? (
        <button type="button" className="nc-row nc-tap" role="switch" aria-checked={n.done} disabled={locked} onClick={() => onLog({ done: !n.done })}>
          <span className="nc-icon"><NiyamIcon name={n.icon} /></span>
          <span className="nc-names">{names}</span>
          <span className="nc-check" aria-hidden="true"><Tick /></span>
        </button>
      ) : (
        <div className="nc-row">
          <span className="nc-icon"><NiyamIcon name={n.icon} /></span>
          <span className="nc-names">{names}</span>
          <span className="nc-check" aria-hidden="true"><Tick /></span>
        </div>
      )}

      {(n.type === "count" || n.type === "duration") && (
        <div className="nc-controls">
          <button type="button" className="nc-minus" aria-label={`One less ${n.name}`} disabled={locked || n.value <= 0}
            onClick={() => onLog({ value: Math.max(0, n.value - step) })}>−</button>
          <span className="nc-count" aria-live="polite"><b>{n.value}</b>{n.type === "duration" ? " min" : n.value === 1 ? " time" : " times"}</span>
          <button type="button" className="nc-plus" disabled={locked} onClick={() => onLog({ value: n.value + step })}>+{step}{unit}</button>
        </div>
      )}

      {n.type === "choice" && (
        <div className="nc-controls">
          <button type="button" className="nc-choose" aria-expanded={open} disabled={locked} onClick={() => setOpen(!open)}>
            {n.choice ? (n.options.find((o) => o.value === n.choice)?.en ?? n.choice) : "Choose one"}
          </button>
        </div>
      )}
      {n.type === "multi" && (
        <div className="nc-boxes" role="group" aria-label={n.name}>
          {n.options.map((o) => {
            const on = pickedOf(n).has(o.value);
            return (
              <button key={o.value} type="button" className="nc-box" role="checkbox" aria-checked={on} disabled={locked}
                onClick={() => onLog({ choice: toggled(n, o.value) })}>
                <span className="nc-box-tick" aria-hidden="true">{on && <Tick />}</span>
                <span className="nc-box-text">
                  <span>{o.en}</span>
                  {o.hi && <span className="hi" lang="hi">{o.hi}</span>}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {n.type === "choice" && open && !locked && (
        <div className="chips nc-options" role="group" aria-label={n.name}>
          {n.options.map((o) => (
            <button key={o.value} type="button" className="chip" aria-pressed={n.choice === o.value}
              onClick={() => { onLog({ choice: n.choice === o.value ? null : o.value }); setOpen(false); }}>
              {o.en}{o.hi && <span className="hi" lang="hi"> {o.hi}</span>}
              {o.points !== undefined && <span className="opt-pts"> · {o.points} AP</span>}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}
