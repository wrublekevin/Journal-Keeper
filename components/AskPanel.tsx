"use client";

import { useEffect, useState } from "react";
import { selectEntries } from "@/lib/ask";
import { formatShort } from "@/lib/dates";
import { deleteExploration, listExplorations, saveExploration, type AskResult, type Exploration } from "@/lib/journal";
import { supabase } from "@/lib/supabase";
import { CloseIcon } from "./icons";

export default function AskPanel({
  userId,
  dek,
  entries,
  onOpen,
}: {
  userId: string;
  dek: CryptoKey;
  entries: Record<string, string>;
  onOpen: (date: string) => void;
}) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AskResult | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [saved, setSaved] = useState<Exploration[]>([]);

  useEffect(() => {
    listExplorations(userId, dek).then(setSaved).catch(() => {});
  }, [userId, dek]);

  const count = Object.values(entries).filter((t) => t?.trim()).length;

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setSavedId(null);
    try {
      const { selected, partial, total } = selectEntries(entries, question);
      if (selected.length === 0) throw new Error("Write a few entries first, then ask.");
      const { data } = await supabase().auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session expired. Lock and unlock to continue.");
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question, entries: selected, partial, total }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn't answer right now.");
      setResult(body.result as AskResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't answer right now.");
    } finally {
      setBusy(false);
    }
  };

  const keep = async () => {
    if (!result) return;
    const ex = await saveExploration(userId, dek, result);
    setSaved((s) => [ex, ...s]);
    setSavedId(ex.id);
  };

  const remove = async (id: string) => {
    await deleteExploration(userId, id);
    setSaved((s) => s.filter((x) => x.id !== id));
    if (savedId === id) setSavedId(null);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <form onSubmit={ask} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <label htmlFor="ask" className="sr-only">Ask your journal</label>
        <textarea
          id="ask"
          className="askbox journal"
          rows={3}
          autoFocus
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) ask(e);
          }}
          placeholder="Ask your journal — e.g. are there connections between Seneca, Vonnegut and my creative work?"
        />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div className="label" style={{ letterSpacing: "0.16em" }}>Reads across your {count} {count === 1 ? "entry" : "entries"}</div>
          <button className="btn btn-solid" disabled={busy || !question.trim()}>{busy ? "Reading…" : "Ask"}</button>
        </div>
      </form>

      {error && <div className="error" role="alert">{error}</div>}

      {result && (
        <article className="section first" aria-live="polite">
          <div className="label">Answer</div>
          <div className="prose" style={{ fontSize: 13 }}>{result.answer}</div>
          {result.connections.map((c, i) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid var(--rule)", paddingTop: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.14em" }}>{c.title}</div>
              <div className="prose">{c.explanation}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {c.dates.map((d) => <button key={d} className="chip" onClick={() => onOpen(d)}>{formatShort(d)}</button>)}
              </div>
            </div>
          ))}
          {result.quotes.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12, borderTop: "1px solid var(--rule)", paddingTop: 14 }}>
              <div className="label">In your words</div>
              {result.quotes.map((q, i) => (
                <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <blockquote style={{ fontSize: 19 }}>“{q.text}”</blockquote>
                  <button className="textlink underline muted" style={{ alignSelf: "flex-start", height: 30 }} onClick={() => onOpen(q.date)}>{formatShort(q.date)} ›</button>
                </div>
              ))}
            </div>
          )}
          <div className="label" style={{ letterSpacing: "0.12em", lineHeight: 1.7 }}>
            {result.partial ? `Read the ${result.entryCount} most relevant entries.` : `Read all ${result.entryCount} entries.`}
            {result.outsideKnowledge ? ` ${result.outsideKnowledge}` : ""}
          </div>
          <div>
            <button className="btn btn-sm" disabled={!!savedId} onClick={keep}>{savedId ? "Saved" : "Save to explorations"}</button>
          </div>
        </article>
      )}

      {saved.length > 0 && (
        <section className="section">
          <div className="label">Explorations</div>
          {saved.map((ex) => (
            <div key={ex.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <button
                className="result"
                style={{ borderTop: "none", padding: "6px 0", flex: 1 }}
                onClick={() => {
                  setResult(ex.result);
                  setQuestion(ex.result.question);
                  setSavedId(ex.id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                <span className="journal" style={{ fontSize: 16 }}>{ex.result.question}</span>
                <span className="label">{new Date(ex.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
              </button>
              <button className="iconbtn" aria-label={`Delete exploration: ${ex.result.question}`} onClick={() => remove(ex.id)}><CloseIcon size={12} /></button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
