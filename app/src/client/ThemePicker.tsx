"use client";
import { useState } from "react";
import { readTheme, setTheme, type ThemeChoice } from "./theme";

const CHOICES: { v: ThemeChoice; en: string; hi: string; icon: string }[] = [
  { v: "light", en: "Light", hi: "उजला", icon: "☀" },
  { v: "dark", en: "Dark", hi: "गहरा", icon: "☾" },
  { v: "auto", en: "Auto", hi: "अपने आप", icon: "◐" },
];

/** Light, dark or auto (dark after sunset), for this phone. */
export function ThemePicker() {
  const [t, setT] = useState<ThemeChoice | null>(() => (typeof window === "undefined" ? null : readTheme()));
  if (!t) return null;
  return (
    <div className="stack" role="radiogroup" aria-labelledby="theme-l">
      <p id="theme-l" className="theme-label">Theme <span className="hi" lang="hi">रंग</span></p>
      <div className="theme-pick">
        {CHOICES.map((c) => (
          <button key={c.v} type="button" role="radio" aria-checked={t === c.v} onClick={() => { setTheme(c.v); setT(c.v); }}>
            <span aria-hidden="true" className="theme-i">{c.icon}</span>
            <span>{c.en}</span>
            <span className="hi" lang="hi">{c.hi}</span>
          </button>
        ))}
      </div>
      {t === "auto" && <p className="hint">Dark from 6:45 in the evening to 6 in the morning.</p>}
    </div>
  );
}
