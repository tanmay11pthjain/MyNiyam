"use client";

// Light, dark, or auto (dark from 6:45 PM to 6 AM, as on the landing page). Kept on this phone under
// the same key the landing page and the start-up script in app/layout.tsx read: "day", "night" or none.

export type ThemeChoice = "auto" | "light" | "dark";
const KEY = "myniyam-theme";

export function readTheme(): ThemeChoice {
  try {
    const t = localStorage.getItem(KEY);
    return t === "night" ? "dark" : t === "day" ? "light" : "auto";
  } catch { return "auto"; }
}

const autoIsDark = () => { const n = new Date(), h = n.getHours() + n.getMinutes() / 60; return h >= 18.75 || h < 6; };

export function setTheme(t: ThemeChoice) {
  try {
    if (t === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, t === "dark" ? "night" : "day");
  } catch { /* private mode: still applies for this visit */ }
  const dark = t === "dark" || (t === "auto" && autoIsDark());
  if (dark) document.documentElement.setAttribute("data-theme", "night"); else document.documentElement.removeAttribute("data-theme");
}
