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
      // For calendar periods, give Claude last period's overview so it can say how this one differed.
      let previous: { label: string; overview: string } | null = null;
      if (period !== "two") {
        const prevRange = periodRange(period, today, offset - 1);
        const prevCached = await loadSummary(userId, dek, prevRange.key).catch(() => null);
        if (prevCached?.summary?.v === 2 && prevCached.summary.overview) previous = { label: prevRange.label, overview: prevCached.summary.overview };
      }
      const res = await fetch("/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ label: range.label, entries: inRange, previous }),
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
  }, [dek, inRange, range.key, range.label, userId, period, today, offset]);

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
      // Summaries written in the old fragmented format get rewritten.
      if (cached && cached.summary?.v === 2) setState({ kind: "ready", summary: cached.summary, stale: cached.sourceHash !== hash });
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
    <article className="reflection">
      {stale && (
        <div className="stale">
          <span className="label">You&apos;ve written more since this was written.</span>
          <button className="btn btn-sm" onClick={onRefresh}>Refresh</button>
        </div>
      )}

      {summary.overview && <p className="reading lead">{summary.overview}</p>}

      {summary.threads.map((t, i) => (
        <section key={i} className="thread">
          <h2 className="thread-title"><span className="exp thread-num">{String(i + 1).padStart(2, "0")}</span>{t.title}</h2>
          <p className="reading">{t.body}</p>
          {t.quote && (
            <figure className="inline-quote">
              <blockquote>“{t.quote.text}”</blockquote>
              <figcaption><button className="textlink underline muted" onClick={() => onOpen(t.quote!.date)}>{formatShort(t.quote.date)} ›</button></figcaption>
            </figure>
          )}
          {t.dates.length > 0 && (
            <div className="thread-dates">
              {t.dates.map((d) => <button key={d} className="chip" onClick={() => onOpen(d)}>{formatShort(d)}</button>)}
            </div>
          )}
        </section>
      ))}

      {summary.shifted && (
        <section className="thread">
          <h2 className="thread-title">What shifted</h2>
          <p className="reading">{summary.shifted}</p>
        </section>
      )}

      {summary.compared && (
        <section className="thread">
          <h2 className="thread-title">Compared with {summary.comparedLabel}</h2>
          <p className="reading">{summary.compared}</p>
        </section>
      )}

      {summary.people.length > 0 && (
        <div className="people-line">
          <span className="label">People</span>
          <span className="small">{summary.people.map((p) => `${p.name} (${p.count})`).join(" · ")}</span>
        </div>
      )}
    </article>
  );
}
