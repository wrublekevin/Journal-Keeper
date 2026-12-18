"use client";

import { useMemo, useState } from "react";
import { formatShort } from "@/lib/dates";
import type { Quote } from "@/lib/journal";
import { CloseIcon } from "./icons";

export default function QuotesView({
  quotes,
  today,
  aiEnabled,
  onOpen,
  onAdd,
  onRemove,
}: {
  quotes: Record<string, Quote[]>;
  today: string;
  aiEnabled: boolean;
  onOpen: (date: string) => void;
  onAdd: (date: string, text: string, source: string) => Promise<void>;
  onRemove: (date: string, id: string) => Promise<void>;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const list = useMemo(
    () =>
      Object.keys(quotes)
        .sort()
        .reverse()
        .flatMap((d) => quotes[d].map((q) => ({ ...q, date: d }))),
    [quotes],
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onAdd(date, text.trim(), source.trim());
      setText("");
      setSource("");
      setAdding(false);
    } catch {
      setError("Couldn't save that quote. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="themes">
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h1 className="h1">Quotes</h1>
        <div className="label" style={{ letterSpacing: "0.16em" }}>{list.length} {list.length === 1 ? "quote" : "quotes"}</div>
      </div>

      <div className="small muted" style={{ lineHeight: 1.8 }}>
        {aiEnabled
          ? "Quotes you write into an entry are collected here when you put the entry away with →."
          : "AI features are off, so quotes aren't collected automatically. You can still add them by hand."}
      </div>

      {!adding ? (
        <div><button className="btn btn-sm" onClick={() => { setAdding(true); setDate(today); }}>Add a quote</button></div>
      ) : (
        <form className="inlineform" onSubmit={submit} style={{ borderTop: "1px solid var(--ink)", paddingTop: 20 }}>
          <div className="field">
            <label htmlFor="q-text">Quote</label>
            <textarea id="q-text" className="askbox journal" rows={3} autoFocus required value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", gap: 12 }}>
            <div className="field"><label htmlFor="q-source">From (optional)</label><input id="q-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Seneca, a book, a friend…" /></div>
            <div className="field"><label htmlFor="q-date">Date</label><input id="q-date" type="date" required max={today} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          </div>
          {error && <div className="error" role="alert">{error}</div>}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-solid btn-sm" disabled={busy}>{busy ? "Saving…" : "Save quote"}</button>
            <button type="button" className="btn btn-sm" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}

      {list.length === 0 ? (
        <div className="section first"><div className="small muted">No quotes yet.</div></div>
      ) : (
        <div className="quote-list">
          {list.map((q) => (
            <figure key={`${q.date}-${q.id}`} className="quote-item">
              <blockquote>“{q.text}”</blockquote>
              <figcaption className="quote-meta">
                {q.source && <span className="small">— {q.source}</span>}
                <button className="textlink underline muted" onClick={() => onOpen(q.date)}>{formatShort(q.date)}{q.date.slice(0, 4) !== today.slice(0, 4) ? `, ${q.date.slice(0, 4)}` : ""} ›</button>
                <button className="iconbtn quote-remove" aria-label={`Remove quote: ${q.text.slice(0, 40)}`} onClick={() => onRemove(q.date, q.id)}><CloseIcon size={11} /></button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </main>
  );
}
