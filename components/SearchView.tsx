"use client";

import { useMemo, useState } from "react";
import { formatLong } from "@/lib/dates";
import AskPanel from "./AskPanel";

const SNIPPET = 140;

export default function SearchView({
  userId,
  dek,
  entries,
  aiEnabled,
  onOpen,
  onSettings,
}: {
  userId: string;
  dek: CryptoKey;
  entries: Record<string, string>;
  aiEnabled: boolean;
  onOpen: (date: string) => void;
  onSettings: () => void;
}) {
  const [mode, setMode] = useState<"words" | "ask">("words");
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();

  const results = useMemo(() => {
    if (!query) return [];
    return Object.keys(entries)
      .sort()
      .reverse()
      .filter((d) => entries[d]?.toLowerCase().includes(query))
      .map((d) => {
        const t = entries[d];
        const i = t.toLowerCase().indexOf(query);
        const start = Math.max(0, i - SNIPPET / 2);
        const end = Math.min(t.length, i + query.length + SNIPPET / 2);
        return {
          date: d,
          pre: (start > 0 ? "…" : "") + t.slice(start, i),
          hit: t.slice(i, i + query.length),
          post: t.slice(i + query.length, end) + (end < t.length ? "…" : ""),
        };
      });
  }, [entries, query]);

  return (
    <main className="page search" style={{ paddingBottom: 64 }}>
      <h1 className="h1">Search</h1>
      <div className="periods" role="group" aria-label="Search mode">
        <button className="pill" aria-pressed={mode === "words"} onClick={() => setMode("words")}>Words</button>
        <button className="pill" aria-pressed={mode === "ask"} onClick={() => setMode("ask")}>Ask</button>
      </div>

      {mode === "words" && (
        <>
          <label htmlFor="q" className="sr-only">Search your entries</label>
          <input id="q" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your entries" />
          <div className="label" style={{ letterSpacing: "0.16em" }}>
            {query ? `${results.length} ${results.length === 1 ? "result" : "results"} · ` : ""}Searched on this device
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {results.map((r) => (
              <button key={r.date} className="result" onClick={() => onOpen(r.date)}>
                <span className="label">{formatLong(r.date)}</span>
                <span className="journal" style={{ fontSize: 17, lineHeight: 1.6 }}>{r.pre}<mark>{r.hit}</mark>{r.post}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {mode === "ask" &&
        (aiEnabled ? (
          <AskPanel userId={userId} dek={dek} entries={entries} onOpen={onOpen} />
        ) : (
          <AiOff onSettings={onSettings} />
        ))}
    </main>
  );
}

export function AiOff({ onSettings }: { onSettings: () => void }) {
  return (
    <div className="section first" style={{ alignItems: "flex-start" }}>
      <div className="small muted" style={{ lineHeight: 1.8 }}>
        AI features are off, so none of your writing leaves this device. Turn them on in Settings to use Ask and Themes.
      </div>
      <button className="btn btn-sm" onClick={onSettings}>Open settings</button>
    </div>
  );
}
