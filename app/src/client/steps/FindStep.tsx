"use client";
import { useEffect, useRef, useState, lazy, Suspense } from "react";
import { useBack } from "../back";
import { api, say } from "../api";
import { Button, CityLine, Chevron, Msg, SanghLogo, Title } from "../ui";
import { JOIN_CODE_LENGTH, normalizeJoinCode } from "@/lib/join-code";
import type { SanghCard } from "@/lib/api-types";

const QrScanner = lazy(() => import("../QrScanner"));

type Words = { en: string; hi: string };
type Found = { kind: "loading" } | { kind: "done"; sanghs: SanghCard[] } | { kind: "error"; words: Words };

/**
 * Step 1: join with the pathshala's name. One box takes the name (a list of matches appears as you type)
 * or the pathshala's 6-letter code. A QR code or a join link (/j/HEER01, ?code=) works too.
 */
export function FindStep({ initialCode, onFound }: { initialCode?: string; onFound: (s: SanghCard) => void }) {
  const [scan, setScan] = useState(false);
  const [q, setQ] = useState((initialCode ?? "").trim().slice(0, 60));
  const [city, setCity] = useState<string | null>(null);
  const [cities, setCities] = useState<string[]>([]);
  const [found, setFound] = useState<Found>({ kind: "loading" });
  const [byCode, setByCode] = useState<SanghCard | null>(null);
  const [codeErr, setCodeErr] = useState<Words | null>(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  useBack(() => setScan(false), scan);
  const tried = useRef<string | null>(null);

  async function lookup(raw: string): Promise<boolean> {
    const clean = normalizeJoinCode(raw);
    if (!clean) return false;
    setBusy(true); setCodeErr(null);
    const r = await api<{ sangh: SanghCard }>(`/api/sanghs/by-code/${clean}`);
    setBusy(false);
    if (r.ok) { onFound(r.data.sangh); return true; }
    setCodeErr(say(r.err));
    return false;
  }

  // A code from the link (/j/HEER01 or ?code=) is looked up straight away.
  useEffect(() => {
    if (initialCode && tried.current !== initialCode) { tried.current = initialCode; void lookup(initialCode); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  // As you type: pathshalas whose name matches, and the pathshala with that code if it looks like one.
  useEffect(() => {
    let live = true;
    const text = q.trim();
    const t = setTimeout(async () => {
      setFound({ kind: "loading" });
      const params = new URLSearchParams({ q: text });
      if (city) params.set("city", city);
      const code = normalizeJoinCode(text);
      const [r, c] = await Promise.all([
        api<{ sanghs: SanghCard[]; cities: string[] }>(`/api/sanghs/search?${params}`),
        code ? api<{ sangh: SanghCard }>(`/api/sanghs/by-code/${code}`) : Promise.resolve(null),
      ]);
      if (!live) return;
      setByCode(c && c.ok ? c.data.sangh : null);
      if (r.ok) { setFound({ kind: "done", sanghs: r.data.sanghs }); setCities(r.data.cities); }
      else setFound({ kind: "error", words: say(r.err) });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q, city, retry]);

  if (scan) {
    return (
      <div className="screen">
        <Title en="Scan the QR code" hi="QR कोड स्कैन करें" lead="Point your camera at the code on your pathshala's poster." />
        <div className="mt-5">
          <Suspense fallback={<div className="skel" style={{ aspectRatio: 1 }} />}>
            <QrScanner onCode={(c) => { setScan(false); setQ(c); void lookup(c); }} />
          </Suspense>
        </div>
        <div className="push"><Button kind="secondary" onClick={() => setScan(false)}>Type the name instead</Button></div>
      </div>
    );
  }

  const list = found.kind === "done" ? found.sanghs.filter((s) => s.id !== byCode?.id) : [];
  const nothing = found.kind === "done" && list.length === 0 && !byCode;

  return (
    <div className="screen">
      <Title en="Join with pathshala name" hi="पाठशाला के नाम से जुड़ें" lead="Type your pathshala's name, then tap it below. A pathshala code works too." />
      <form className="stack mt-5" role="search" noValidate onSubmit={(e) => {
        e.preventDefault();
        // Enter: a code opens its pathshala; one match opens that one.
        if (normalizeJoinCode(q)) void lookup(q);
        else if (list.length === 1) onFound(list[0]);
      }}>
        <label className="label" htmlFor="q">Pathshala name or code <span className="hi" lang="hi">पाठशाला का नाम या कोड</span></label>
        <input id="q" className="input" type="search" value={q} placeholder="e.g. Heer Jain Pathshala"
          autoComplete="off" autoCapitalize="words" spellCheck={false} maxLength={60} enterKeyHint="search"
          aria-describedby="q-msg" onChange={(e) => { setQ(e.target.value); setCodeErr(null); }} />
        <Msg id="q-msg" text={codeErr} />
        {cities.length > 1 && (
          <div className="chips" role="group" aria-label="City">
            <button type="button" className="chip" aria-pressed={city === null} onClick={() => setCity(null)}>All cities</button>
            {cities.map((c) => (
              <button key={c} type="button" className="chip" aria-pressed={city === c} onClick={() => setCity(c)}>{c}</button>
            ))}
          </div>
        )}
      </form>

      <div className="stack mt-5" aria-live="polite" aria-busy={found.kind === "loading" || busy || undefined}>
        {found.kind === "loading" && <><div className="skel" /><div className="skel" /></>}
        {found.kind === "error" && (
          <div className="banner err"><span>{found.words.en}</span><Button kind="secondary" onClick={() => setRetry((n) => n + 1)}>Try again</Button></div>
        )}
        {found.kind === "done" && byCode && <SanghRow s={byCode} note={`Code ${byCode.joinCode}`} onPick={onFound} />}
        {found.kind === "done" && list.map((s) => <SanghRow key={s.id} s={s} onPick={onFound} />)}
        {nothing && (
          <div className="notice"><b>No pathshala found</b><span>Try a shorter name, pick &ldquo;All cities&rdquo;, or ask your teacher for the pathshala code ({JOIN_CODE_LENGTH} letters).</span></div>
        )}
      </div>

      <div className="divider">or</div>
      <Button kind="secondary" onClick={() => setScan(true)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M8 12h8" /></svg>
        Scan QR code
      </Button>
      <p className="hint center push">Already joined? <a href="/login">Log in</a></p>
    </div>
  );
}

function SanghRow({ s, note, onPick }: { s: SanghCard; note?: string; onPick: (s: SanghCard) => void }) {
  return (
    <button type="button" className="choice" onClick={() => onPick(s)}>
      <SanghLogo name={s.name} url={s.logoUrl} />
      <span className="grow"><span className="t">{s.name}</span><span className="s"><CityLine city={s.city} />{note ? ` · ${note}` : ""}</span></span>
      <Chevron />
    </button>
  );
}
