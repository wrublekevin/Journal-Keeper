/**
 * End-to-end encryption for journal entries.
 *
 * Design
 * - Every account has one random 256-bit data key (DEK). All entries and
 *   summaries are encrypted with it using AES-GCM.
 * - The DEK is never stored in plain form. It is stored twice, "wrapped":
 *     1. with a key derived from the user's password (PBKDF2-SHA256, random salt)
 *     2. with a key derived from the user's recovery key
 * - The password itself never reaches the server. Supabase receives a
 *   separate "auth password": PBKDF2 of the password with an email-based salt
 *   and a different label, so knowing it does not reveal the wrapping key.
 * - Each ciphertext is bound to its owner and date (AES-GCM additional data),
 *   so rows can't be swapped between days or accounts without detection.
 */

const te = new TextEncoder();
const td = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

export const KDF_ITERATIONS = 600_000;
export const AUTH_ITERATIONS = 200_000;
const AUTH_LABEL = "journal-keeper/auth/v1/";

type Bytes = Uint8Array<ArrayBuffer>;

export interface KeyBundle {
  kdf_iterations: number;
  kdf_salt: string;
  wrapped_dek_pw: string;
  iv_pw: string;
  rk_salt: string;
  wrapped_dek_rk: string;
  iv_rk: string;
}

export interface Sealed {
  ciphertext: string;
  iv: string;
}

// ---------- encoding helpers ----------

export function randomBytes(n: number): Bytes {
  const out = new Uint8Array(new ArrayBuffer(n));
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function toB64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function fromB64(s: string): Bytes {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function utf8(s: string): Bytes {
  const encoded = te.encode(s);
  const out = new Uint8Array(new ArrayBuffer(encoded.length));
  out.set(encoded);
  return out;
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- recovery keys ----------

// Crockford base32: no I, L, O or U, so it is hard to misread when written down.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 120 random bits as 24 characters, shown as six groups of four. */
export function generateRecoveryKey(): string {
  const bytes = randomBytes(15);
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.match(/.{4}/g)!.join("-");
}

/** Accepts the key however it was typed: lower case, spaces, missing dashes, O for 0. */
export function normalizeRecoveryKey(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

export function isPlausibleRecoveryKey(input: string): boolean {
  const k = normalizeRecoveryKey(input);
  return k.length === 24 && [...k].every((c) => ALPHABET.includes(c));
}

// ---------- key derivation ----------

async function passwordMaterial(secret: string): Promise<CryptoKey> {
  return subtle().importKey("raw", utf8(secret.normalize("NFKC")), "PBKDF2", false, [
    "deriveBits",
    "deriveKey",
  ]);
}

/** What Supabase sees instead of the real password. */
export async function deriveAuthPassword(email: string, password: string): Promise<string> {
  const base = await passwordMaterial(password);
  const bits = await subtle().deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: utf8(AUTH_LABEL + email.trim().toLowerCase()), iterations: AUTH_ITERATIONS },
    base,
    256,
  );
  return toHex(bits);
}

async function deriveWrappingKey(secret: string, salt: Bytes, iterations: number): Promise<CryptoKey> {
  const base = await passwordMaterial(secret);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

async function wrapWith(dek: CryptoKey, secret: string, iterations: number) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const kek = await deriveWrappingKey(secret, salt, iterations);
  const wrapped = await subtle().wrapKey("raw", dek, kek, { name: "AES-GCM", iv });
  return { salt: toB64(salt), iv: toB64(iv), wrapped: toB64(wrapped) };
}

async function unwrapWith(
  wrapped: string,
  iv: string,
  salt: string,
  secret: string,
  iterations: number,
  extractable: boolean,
): Promise<CryptoKey> {
  const kek = await deriveWrappingKey(secret, fromB64(salt), iterations);
  return subtle().unwrapKey(
    "raw",
    fromB64(wrapped),
    kek,
    { name: "AES-GCM", iv: fromB64(iv) },
    { name: "AES-GCM", length: 256 },
    extractable,
    ["encrypt", "decrypt"],
  );
}

/** A non-extractable copy for day-to-day use (safe to keep in IndexedDB). */
export async function toSessionKey(extractableDek: CryptoKey): Promise<CryptoKey> {
  const raw = await subtle().exportKey("raw", extractableDek);
  return subtle().importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

// ---------- key bundles ----------

export async function createKeyBundle(
  password: string,
  recoveryKey: string,
): Promise<{ bundle: KeyBundle; key: CryptoKey }> {
  const dek = await subtle().generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const pw = await wrapWith(dek, password, KDF_ITERATIONS);
  const rk = await wrapWith(dek, normalizeRecoveryKey(recoveryKey), KDF_ITERATIONS);
  return {
    bundle: {
      kdf_iterations: KDF_ITERATIONS,
      kdf_salt: pw.salt,
      wrapped_dek_pw: pw.wrapped,
      iv_pw: pw.iv,
      rk_salt: rk.salt,
      wrapped_dek_rk: rk.wrapped,
      iv_rk: rk.iv,
    },
    key: await toSessionKey(dek),
  };
}

/** Throws if the password is wrong. */
export function unlockWithPassword(bundle: KeyBundle, password: string, extractable = false) {
  return unwrapWith(bundle.wrapped_dek_pw, bundle.iv_pw, bundle.kdf_salt, password, bundle.kdf_iterations, extractable);
}

/** Throws if the recovery key is wrong. */
export function unlockWithRecoveryKey(bundle: KeyBundle, recoveryKey: string, extractable = false) {
  return unwrapWith(
    bundle.wrapped_dek_rk,
    bundle.iv_rk,
    bundle.rk_salt,
    normalizeRecoveryKey(recoveryKey),
    bundle.kdf_iterations,
    extractable,
  );
}

export async function rewrapForPassword(extractableDek: CryptoKey, password: string) {
  const pw = await wrapWith(extractableDek, password, KDF_ITERATIONS);
  return { kdf_iterations: KDF_ITERATIONS, kdf_salt: pw.salt, wrapped_dek_pw: pw.wrapped, iv_pw: pw.iv };
}

export async function rewrapForRecoveryKey(extractableDek: CryptoKey, recoveryKey: string) {
  const rk = await wrapWith(extractableDek, normalizeRecoveryKey(recoveryKey), KDF_ITERATIONS);
  return { rk_salt: rk.salt, wrapped_dek_rk: rk.wrapped, iv_rk: rk.iv };
}

// ---------- sealing text ----------

export async function sealText(key: CryptoKey, text: string, context: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: "AES-GCM", iv, additionalData: utf8(context) }, key, utf8(text));
  return { ciphertext: toB64(ct), iv: toB64(iv) };
}

export async function openText(key: CryptoKey, sealed: Sealed, context: string): Promise<string> {
  const pt = await subtle().decrypt(
    { name: "AES-GCM", iv: fromB64(sealed.iv), additionalData: utf8(context) },
    key,
    fromB64(sealed.ciphertext),
  );
  return td.decode(pt);
}

/** Used to tell whether a cached summary is out of date. */
export async function fingerprint(text: string): Promise<string> {
  return toHex(await subtle().digest("SHA-256", utf8(text)));
}
