// Data access. Everything stored here is either ciphertext or harmless
// metadata (entry dates, settings). Row-level security limits every query
// to the signed-in user's own rows.

import { supabase } from "./supabase";
import { openText, sealText, type KeyBundle } from "./crypto";

export interface Settings {
  cutoffHour: number;
  night: boolean;
  focus: boolean;
}

export const DEFAULT_SETTINGS: Settings = { cutoffHour: 4, night: false, focus: true };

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
  return { ...DEFAULT_SETTINGS, ...((data?.settings as Partial<Settings>) ?? {}) };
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

export interface Summary {
  threads: { title: string; summary: string; dates: string[] }[];
  quotes: { text: string; date: string }[];
  work: string;
  connections: string;
  throughlines: string;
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
