"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fingerprint } from "@/lib/crypto";
import { formatShort, periodRange, type Period } from "@/lib/dates";
import { loadSummary, storeSummary, type Summary } from "@/lib/journal";
import { supabase } from "@/lib/supabase";
import { ChevronLeft, ChevronRight } from "./icons";
import { AiOff } from "./SearchView";

const MIN_ENTRIES = 3;

type State =
  | { kind: "loading" }
  | { kind: "thin"; count: number }
  | { kind: "working" }
  | { kind: "ready"; summary: Summary; stale: boolean }
  | { kind: "error"; message: string };

export default function ThemesView({
  userId,
  dek,
  entries,
  today,
  aiEnabled,
  onOpen,
  onSettings,
}: {
  userId: string;
  dek: CryptoKey;
  entries: Record<string, string>;
  today: string;
  aiEnabled: boolean;
  onOpen: (date: string) => void;
  onSettings: () => void;
}) {
  const [period, setPeriod] = useState<Period>("two");
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState<State>({ kind: "loading" });

  const range = periodRange(period, today, offset);
  const earliest = useMemo(() => Object.keys(entries).filter((d) => entries[d]?.trim()).sort()[0] ?? today, [entries, today]);
  const inRange = useMemo(
    () =>
      Object.keys(entries)
        .filter((d) => d >= range.start && d <= range.end && entries[d]?.trim())
        .sort()
        .map((date) => ({ date, text: entries[date] })),
    [entries, range.start, range.end],
  );

  const generate = useCallback(async () => {
    setState({ kind: "working" });
    try {
      const { data } = await supabase().auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session expired. Lock and unlock to continue.");
      const res = await fetch("/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ label: range.label, entries: inRange }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn't write the summary.");
      const summary = body.summary as Summary;
      const hash = await fingerprint(JSON.stringify(inRange));
      await storeSummary(userId, dek, range.key, summary, hash);
      setState({ kind: "ready", summary, stale: false });
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : "Couldn't write the summary." });
    }
  }, [dek, inRange, range.key, range.label, userId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setState({ kind: "loading" });
      if (!aiEnabled) return;
      if (inRange.length < MIN_ENTRIES) {
        setState({ kind: "thin", count: inRange.length });
        return;
      }
      const hash = await fingerprint(JSON.stringify(inRange));
      const cached = await loadSummary(userId, dek, range.key).catch(() => null);
      if (cancelled) return;
      if (cached) setState({ kind: "ready", summary: cached.summary, stale: cached.sourceHash !== hash });
      else generate();
    })();
    return () => {
      cancelled = true;
    };
    // Re-run when the period changes, not on every keystroke elsewhere.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.key, inRange.length, aiEnabled]);

  const pick = (p: Period) => {
    setPeriod(p);
    setOffset(0);
  };
  const isCal = period !== "two";
  const canGoBack = isCal && periodRange(period, today, offset - 1).end >= earliest;

  return (
    <main className="themes">
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <h1 className="h1">Themes</h1>
        <div className="periods" role="group" aria-label="Summary period">
          <button className="pill" aria-pressed={period === "two"} onClick={() => pick("two")}>The last 2 weeks</button>
          <span className="divider" aria-hidden="true" />
          <button className="pill" aria-pressed={period === "month"} onClick={() => pick("month")}>Month</button>
          <button className="pill" aria-pressed={period === "quarter"} onClick={() => pick("quarter")}>Quarter</button>
          <button className="pill" aria-pressed={period === "year"} onClick={() => pick("year")}>Year</button>
        </div>
        <div className="rangerow">
          {isCal && <button className="iconbtn arrow" style={{ width: 36, height: 36 }} aria-label="Previous period" disabled={!canGoBack} onClick={() => setOffset(offset - 1)}><ChevronLeft h={14} /></button>}
          <span style={{ color: "var(--ink)", fontSize: 12, letterSpacing: "0.2em" }}>{range.label}</span>
          {isCal && <button className="iconbtn arrow" style={{ width: 36, height: 36 }} aria-label="Next period" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}><ChevronRight h={14} /></button>}
          <span style={{ marginLeft: 12 }}>Based on {inRange.length} {inRange.length === 1 ? "entry" : "entries"}</span>
        </div>
      </div>

      {!aiEnabled && <AiOff onSettings={onSettings} />}
      {aiEnabled && state.kind === "loading" && <div className="label">Loading…</div>}
      {aiEnabled && state.kind === "working" && <div className="label">Reading your entries…</div>}
      {aiEnabled && state.kind === "thin" && (
        <div className="section first"><div className="small muted" style={{ lineHeight: 1.8 }}>
          {state.count === 0 ? "No entries in this period yet." : `Only ${state.count} ${state.count === 1 ? "entry" : "entries"} so far.`} Themes start once there are {MIN_ENTRIES} or more.
        </div></div>
      )}
      {aiEnabled && state.kind === "error" && (
        <div className="section first" style={{ alignItems: "flex-start" }}>
          <div className="error" role="alert">{state.message}</div>
          <button className="btn btn-sm" onClick={generate}>Try again</button>
        </div>
      )}
      {aiEnabled && state.kind === "ready" && <SummaryBody summary={state.summary} stale={state.stale} onRefresh={generate} onOpen={onOpen} />}

      <div className="label" style={{ letterSpacing: "0.16em", borderTop: "1px solid var(--rule)", paddingTop: 16 }}>
        Themes only reflect what you wrote. No advice, no recommendations.
      </div>
    </main>
  );
}

function SummaryBody({ summary, stale, onRefresh, onOpen }: { summary: Summary; stale: boolean; onRefresh: () => void; onOpen: (d: string) => void }) {
  return (
    <>
      {stale && (
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <span className="label">You&apos;ve written more since this summary.</span>
          <button className="btn btn-sm" onClick={onRefresh}>Refresh</button>
        </div>
      )}
      {summary.threads.length > 0 && (
        <section className="section first">
          <div className="label">Main threads</div>
          <div className="threads">
            {summary.threads.map((t, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div className="exp" style={{ fontSize: 32 }}>{String(i + 1).padStart(2, "0")}</div>
                <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: "0.14em" }}>{t.title}</div>
                <div style={{ fontSize: 12, lineHeight: 1.7, color: "#333" }}>{t.summary}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {t.dates.map((d) => <button key={d} className="chip" onClick={() => onOpen(d)}>{formatShort(d)}</button>)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {summary.quotes.length > 0 && (
        <section className="section">
          <div className="label">In your words</div>
          {summary.quotes.map((q, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <blockquote>“{q.text}”</blockquote>
              <button className="textlink underline muted" style={{ alignSelf: "flex-start", height: 32 }} onClick={() => onOpen(q.date)}>{formatShort(q.date)} ›</button>
            </div>
          ))}
        </section>
      )}
      <div className="two section">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="label">Work</div>
          <div className="prose">{summary.work || "Work didn’t come up much."}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="label">Connections</div>
          <div className="prose">{summary.connections || "No one stood out by name."}</div>
        </div>
      </div>
      <section className="section">
        <div className="label">Throughlines</div>
        <div className="prose">{summary.throughlines}</div>
      </section>
    </>
  );
}
