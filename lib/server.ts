// Shared helpers for the API routes (server-only).

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
export const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export interface Entry {
  date: string;
  text: string;
}

export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

/** Returns the signed-in user's id, or a response to send back instead. */
export async function requireUser(req: Request): Promise<{ userId: string } | { response: NextResponse }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!process.env.ANTHROPIC_API_KEY || !url || !key) return { response: fail(503, "AI features aren't set up yet.") };
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return { response: fail(401, "Please sign in again.") };
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return { response: fail(401, "Please sign in again.") };
  return { userId: data.user.id };
}

export function anthropic() {
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, baseURL: process.env.ANTHROPIC_BASE_URL || undefined });
}

export function readEntries(raw: unknown, max: number): Entry[] {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .filter((e): e is Entry => !!e && typeof e.date === "string" && isoDate.test(e.date) && typeof e.text === "string")
    .slice(0, max);
}

/** Trims very long input evenly so every day is still represented. */
export function entriesAsXml(entries: Entry[], maxChars: number): string {
  const total = entries.reduce((n, e) => n + e.text.length, 0);
  const ratio = total > maxChars ? maxChars / total : 1;
  return entries
    .map((e) => `<entry date="${e.date}">\n${ratio < 1 ? e.text.slice(0, Math.floor(e.text.length * ratio)) : e.text}\n</entry>`)
    .join("\n");
}

export async function structured<T>(system: string, schema: object, content: string, maxTokens = 2000): Promise<T> {
  const msg = await anthropic().messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    system,
    output_config: { format: { type: "json_schema", schema: schema as Record<string, unknown> } },
    messages: [{ role: "user", content }],
  });
  return JSON.parse(msg.content.map((b) => (b.type === "text" ? b.text : "")).join("")) as T;
}

const squash = (t: string) =>
  t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();

/** Keeps only quotes that appear word for word in the entry they claim to come from. */
export function realQuotes(quotes: { text: string; date: string }[] | undefined, entries: Entry[], max = 3) {
  const byDate = new Map(entries.map((e) => [e.date, squash(e.text)]));
  return (quotes ?? []).filter((q) => byDate.has(q.date) && q.text && byDate.get(q.date)!.includes(squash(q.text))).slice(0, max);
}

export function realDates(dates: string[] | undefined, entries: Entry[], max = 10) {
  const known = new Set(entries.map((e) => e.date));
  return [...new Set((dates ?? []).filter((d) => known.has(d)))].sort().slice(0, max);
}

export function logFailure(route: string, e: unknown) {
  const status = e instanceof Anthropic.APIError ? e.status : "";
  // Never log journal text or model output.
  console.error(`${route}: failed`, status, e instanceof Error ? e.name : "");
}
