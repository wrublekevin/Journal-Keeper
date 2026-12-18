// Data access. Everything stored here is either ciphertext or harmless
// metadata (entry dates, settings). Row-level security limits every query
// to the signed-in user's own rows.

import { supabase } from "./supabase";
import { openText, sealText, type KeyBundle } from "./crypto";

export interface Settings {
  cutoffHour: number;
  /** Legacy on/off switch; superseded by `theme`. */
  night: boolean;
  /** "auto" follows the device's light/dark setting. */
  theme: "auto" | "on" | "off";
  focus: boolean;
  /** Themes and Ask. When off, no journal text ever leaves the browser. */
  ai: boolean;
}

export const DEFAULT_SETTINGS: Settings = { cutoffHour: 4, night: false, theme: "auto", focus: true, ai: true };

const entryContext = (userId: string, date: string) => `entry|${userId}|${date}`;
const summaryContext = (userId: string, key: string) => `summary|${userId}|${key}`;

export async function fetchKeyBundle(userId: string): Promise<KeyBundle | null> {
  const { data, error } = await supabase()
    .from("user_keys")
    .select("kdf_iterations,kdf_salt,wrapped_dek_pw,iv_pw,rk_salt,wrapped_dek_rk,iv_rk")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data as KeyBundle | null;
}

export async function insertKeyBundle(userId: string, bundle: KeyBundle): Promise<void> {
  const { error } = await supabase().from("user_keys").insert({ user_id: userId, ...bundle });
  if (error) throw error;
}

export async function updateKeyBundle(userId: string, patch: Partial<KeyBundle>): Promise<void> {
  const { error } = await supabase()
    .from("user_keys")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  if (error) throw error;
}

export async function fetchSettings(userId: string): Promise<Settings> {
  const { data, error } = await supabase().from("profiles").select("settings").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  const stored = (data?.settings as Partial<Settings>) ?? {};
  // Accounts from before "auto" existed keep whatever they had chosen.
  const theme = stored.theme ?? (stored.night ? "on" : "auto");
  return { ...DEFAULT_SETTINGS, ...stored, theme };
}

export async function saveSettings(userId: string, settings: Settings): Promise<void> {
  const { error } = await supabase()
    .from("profiles")
    .upsert({ user_id: userId, settings, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/** Downloads and decrypts every entry. Fine at journal scale (a few hundred KB a year). */
export async function loadEntries(userId: string, key: CryptoKey): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase()
      .from("entries")
      .select("entry_date,ciphertext,iv")
      .eq("user_id", userId)
      .order("entry_date", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    for (const row of data ?? []) {
      out[row.entry_date] = await openText(key, row, entryContext(userId, row.entry_date));
    }
    if (!data || data.length < pageSize) break;
  }
  return out;
}

export async function saveEntry(userId: string, key: CryptoKey, date: string, text: string): Promise<void> {
  if (!text.trim()) {
    const { error } = await supabase().from("entries").delete().eq("user_id", userId).eq("entry_date", date);
    if (error) throw error;
    return;
  }
  const sealed = await sealText(key, text, entryContext(userId, date));
  const { error } = await supabase()
    .from("entries")
    .upsert(
      { user_id: userId, entry_date: date, ...sealed, updated_at: new Date().toISOString() },
      { onConflict: "user_id,entry_date" },
    );
  if (error) throw error;
}

/** A Themes reflection. Version 2 reads as one piece; older cached ones are rewritten. */
export interface Summary {
  v: 2;
  overview: string;
  threads: { title: string; body: string; quote: { text: string; date: string } | null; dates: string[] }[];
  shifted: string;
  people: { name: string; count: number }[];
  compared: string;
  comparedLabel: string;
}

export async function loadSummary(
  userId: string,
  key: CryptoKey,
  periodKey: string,
): Promise<{ summary: Summary; sourceHash: string } | null> {
  const { data, error } = await supabase()
    .from("summaries")
    .select("ciphertext,iv,source_hash")
    .eq("user_id", userId)
    .eq("period_key", periodKey)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  try {
    const json = await openText(key, data, summaryContext(userId, periodKey));
    return { summary: JSON.parse(json) as Summary, sourceHash: data.source_hash };
  } catch {
    return null;
  }
}

export async function storeSummary(
  userId: string,
  key: CryptoKey,
  periodKey: string,
  summary: Summary,
  sourceHash: string,
): Promise<void> {
  const sealed = await sealText(key, JSON.stringify(summary), summaryContext(userId, periodKey));
  const { error } = await supabase()
    .from("summaries")
    .upsert(
      { user_id: userId, period_key: periodKey, source_hash: sourceHash, ...sealed, created_at: new Date().toISOString() },
      { onConflict: "user_id,period_key" },
    );
  if (error) throw error;
}

// ---------- saved "Ask" results ----------

export interface AskResult {
  question: string;
  answer: string;
  connections: { title: string; explanation: string; dates: string[] }[];
  quotes: { text: string; date: string }[];
  outsideKnowledge: string;
  entryCount: number;
  partial: boolean;
}

export interface Exploration {
  id: string;
  createdAt: string;
  result: AskResult;
}

const explorationContext = (userId: string, id: string) => `exploration|${userId}|${id}`;

export async function listExplorations(userId: string, key: CryptoKey): Promise<Exploration[]> {
  const { data, error } = await supabase()
    .from("explorations")
    .select("id,ciphertext,iv,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const out: Exploration[] = [];
  for (const row of data ?? []) {
    try {
      const json = await openText(key, row, explorationContext(userId, row.id));
      out.push({ id: row.id, createdAt: row.created_at, result: JSON.parse(json) as AskResult });
    } catch {
      /* skip anything that can't be decrypted */
    }
  }
  return out;
}

export async function saveExploration(userId: string, key: CryptoKey, result: AskResult): Promise<Exploration> {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const sealed = await sealText(key, JSON.stringify(result), explorationContext(userId, id));
  const { error } = await supabase().from("explorations").insert({ id, user_id: userId, created_at: createdAt, ...sealed });
  if (error) throw error;
  return { id, createdAt, result };
}

export async function deleteExploration(userId: string, id: string): Promise<void> {
  const { error } = await supabase().from("explorations").delete().eq("user_id", userId).eq("id", id);
  if (error) throw error;
}

/** Permanently deletes the account and every row that belongs to it. */
export async function deleteAccount(): Promise<void> {
  const { error } = await supabase().rpc("delete_my_account");
  if (error) throw error;
}

// ---------- per-entry reflections (gist, people, tomorrow's follow-up) ----------
// Stored encrypted in the summaries table under keys like "gist:2026-12-03"
// and "followup:2026-12-04", so no database change is needed.

export interface Reflection {
  gist: string;
  people: string[];
}

export async function loadReflections(userId: string, key: CryptoKey): Promise<Record<string, Reflection>> {
  const { data, error } = await supabase()
    .from("summaries")
    .select("period_key,ciphertext,iv")
    .eq("user_id", userId)
    .like("period_key", "gist:%");
  if (error) throw error;
  const out: Record<string, Reflection> = {};
  for (const row of data ?? []) {
    try {
      out[row.period_key.slice(5)] = JSON.parse(await openText(key, row, summaryContext(userId, row.period_key))) as Reflection;
    } catch {
      /* skip */
    }
  }
  return out;
}

export async function loadFollowup(userId: string, key: CryptoKey, date: string): Promise<string | null> {
  const periodKey = `followup:${date}`;
  const { data, error } = await supabase()
    .from("summaries")
    .select("ciphertext,iv")
    .eq("user_id", userId)
    .eq("period_key", periodKey)
    .maybeSingle();
  if (error || !data) return null;
  try {
    return (JSON.parse(await openText(key, data, summaryContext(userId, periodKey))) as { question: string }).question || null;
  } catch {
    return null;
  }
}

async function storeSealed(userId: string, key: CryptoKey, periodKey: string, value: unknown) {
  const sealed = await sealText(key, JSON.stringify(value), summaryContext(userId, periodKey));
  const { error } = await supabase()
    .from("summaries")
    .upsert(
      { user_id: userId, period_key: periodKey, source_hash: "-", ...sealed, created_at: new Date().toISOString() },
      { onConflict: "user_id,period_key" },
    );
  if (error) throw error;
}

export async function storeReflection(userId: string, key: CryptoKey, date: string, r: Reflection, followup: { date: string; question: string } | null) {
  await storeSealed(userId, key, `gist:${date}`, r);
  if (followup?.question) await storeSealed(userId, key, `followup:${followup.date}`, { question: followup.question, from: date });
}

// ---------- quotes library ----------
// One encrypted row per day ("quotes:2026-12-18") holding that day's quotes.
// "manual" quotes were added by hand and survive when an entry is re-read.

export interface Quote {
  id: string;
  text: string;
  source: string;
  manual?: boolean;
}

export async function loadQuotes(userId: string, key: CryptoKey): Promise<Record<string, Quote[]>> {
  const { data, error } = await supabase()
    .from("summaries")
    .select("period_key,ciphertext,iv")
    .eq("user_id", userId)
    .like("period_key", "quotes:%");
  if (error) throw error;
  const out: Record<string, Quote[]> = {};
  for (const row of data ?? []) {
    try {
      const list = JSON.parse(await openText(key, row, summaryContext(userId, row.period_key))) as Quote[];
      if (list.length) out[row.period_key.slice(7)] = list;
    } catch {
      /* skip */
    }
  }
  return out;
}

export async function saveQuotes(userId: string, key: CryptoKey, date: string, list: Quote[]): Promise<void> {
  const periodKey = `quotes:${date}`;
  if (list.length === 0) {
    const { error } = await supabase().from("summaries").delete().eq("user_id", userId).eq("period_key", periodKey);
    if (error) throw error;
    return;
  }
  await storeSealed(userId, key, periodKey, list);
}
