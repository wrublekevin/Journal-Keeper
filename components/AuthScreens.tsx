"use client";

import { useState } from "react";
import { isPlausibleRecoveryKey } from "@/lib/crypto";

const MIN_PASSWORD = 10;

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

// ---------- sign up ----------
export function SignUp({ onSubmit, onLogin }: { onSubmit: (email: string, pw: string) => Promise<void>; onLogin: () => void }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const { busy, error, setError, run } = useSubmit();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (pw !== pw2) return setError("The passwords don't match.");
    run(() => onSubmit(email.trim(), pw));
  };

  return (
    <form className="narrow" onSubmit={submit}>
      <h1 className="h1 center">Create your account</h1>
      <div className="field"><label htmlFor="su-email">Email</label><input id="su-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></div>
      <div className="field"><label htmlFor="su-pw">Password</label><input id="su-pw" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></div>
      <div className="field"><label htmlFor="su-pw2">Confirm password</label><input id="su-pw2" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
      <div className="note">Your password unlocks your journal. Your entries are encrypted before they leave this device — the person running this site can&apos;t read them, and can&apos;t reset your password for you. <a href="/privacy" target="_blank" rel="noopener" style={{ color: "var(--ink)" }}>How this works</a></div>
      {error && <div className="error" role="alert">{error}</div>}
      <button className="btn btn-solid btn-wide" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
      <button type="button" className="linkbtn" onClick={onLogin}>Already have an account? Log in</button>
    </form>
  );
}

export function CheckEmail({ email, onLogin }: { email: string; onLogin: () => void }) {
  return (
    <div className="narrow center">
      <h1 className="h1">Check your email</h1>
      <p className="small muted" style={{ lineHeight: 1.8 }}>We sent a confirmation link to <span className="journal">{email}</span>. Open it, then log in here to set up your recovery key.</p>
      <button className="btn btn-solid btn-wide" onClick={onLogin}>Log in</button>
    </div>
  );
}

// ---------- recovery key ----------
export function ShowRecoveryKey({ recoveryKey, onDone, step = true }: { recoveryKey: string; onDone: () => void; step?: boolean }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const groups = recoveryKey.split("-");

  const copy = async () => {
    await navigator.clipboard.writeText(recoveryKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const download = () => {
    const text = `Journal Keeper recovery key\n\n${recoveryKey}\n\nIf you forget your password, this key is the only way back into your journal.\nKeep it somewhere safe. Anyone with this key and access to your email could read your journal.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "journal-keeper-recovery-key.txt" });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="medium">
      {step && <div className="label center">Step 2 of 2</div>}
      <h1 className="h1 center">Save your recovery key</h1>
      <p className="center" style={{ fontSize: 13, lineHeight: 1.8, color: "#333", margin: 0 }}>
        If you ever forget your password, this key is the only way back into your journal. We don&apos;t keep a copy. Store it somewhere safe — a password manager, or printed and put away.
      </p>
      <div className="keygrid" aria-label={`Recovery key ${recoveryKey}`}>{groups.map((g, i) => <span key={i}>{g}</span>)}</div>
      <div className="row3">
        <button className="btn btn-sm" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
        <button className="btn btn-sm" onClick={download}>Download</button>
        <button className="btn btn-sm" onClick={() => window.print()}>Print</button>
      </div>
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I&apos;ve saved my recovery key somewhere safe</label>
      <button className="btn btn-solid btn-wide" disabled={!saved} onClick={onDone}>{step ? "Start writing" : "Done"}</button>
    </div>
  );
}

// ---------- log in / unlock ----------
export function LogIn({
  defaultEmail,
  emailLocked,
  onSubmit,
  onForgot,
  onSignUp,
}: {
  defaultEmail?: string;
  emailLocked?: boolean;
  onSubmit: (email: string, pw: string, keep: boolean) => Promise<void>;
  onForgot: (email: string) => Promise<void>;
  onSignUp?: () => void;
}) {
  const [email, setEmail] = useState(defaultEmail ?? "");
  const [pw, setPw] = useState("");
  const [keep, setKeep] = useState(true);
  const [sent, setSent] = useState(false);
  const { busy, error, setError, run } = useSubmit();

  const forgot = () => {
    if (!email.trim()) return setError("Enter your email first.");
    run(async () => {
      await onForgot(email.trim());
      setSent(true);
    });
  };

  return (
    <form className="narrow" onSubmit={(e) => { e.preventDefault(); run(() => onSubmit(email.trim(), pw, keep)); }}>
      <h1 className="h1 center">{emailLocked ? "Unlock your journal" : "Log in"}</h1>
      <div className="field"><label htmlFor="li-email">Email</label><input id="li-email" type="email" autoComplete="email" required readOnly={emailLocked} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></div>
      <div className="field"><label htmlFor="li-pw">Password</label><input id="li-pw" type="password" autoComplete="current-password" required autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></div>
      <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Keep this device unlocked</label>
      {error && <div className="error" role="alert">{error}</div>}
      {sent && <div className="note">Check your email for a link. It will ask for your recovery key and a new password.</div>}
      <button className="btn btn-solid btn-wide" disabled={busy}>{busy ? "Unlocking…" : "Unlock"}</button>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <button type="button" className="linkbtn" onClick={forgot}>Forgot password? Use recovery key</button>
        {onSignUp && <button type="button" className="linkbtn" onClick={onSignUp}>Create account</button>}
      </div>
    </form>
  );
}

// ---------- password reset (from the emailed link) ----------
export function ResetWithRecoveryKey({ onSubmit }: { onSubmit: (recoveryKey: string, pw: string) => Promise<void> }) {
  const [rk, setRk] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const { busy, error, setError, run } = useSubmit();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPlausibleRecoveryKey(rk)) return setError("That doesn't look like a recovery key. It's 24 letters and numbers.");
    if (pw.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (pw !== pw2) return setError("The passwords don't match.");
    run(() => onSubmit(rk, pw));
  };

  return (
    <form className="narrow" onSubmit={submit}>
      <h1 className="h1 center">Set a new password</h1>
      <div className="note">Your journal is locked with your old password. Enter your recovery key to unlock it, then choose a new password.</div>
      <div className="field"><label htmlFor="rs-rk">Recovery key</label><input id="rs-rk" autoComplete="off" spellCheck={false} required value={rk} onChange={(e) => setRk(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" /></div>
      <div className="field"><label htmlFor="rs-pw">New password</label><input id="rs-pw" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></div>
      <div className="field"><label htmlFor="rs-pw2">Confirm new password</label><input id="rs-pw2" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
      {error && <div className="error" role="alert">{error}</div>}
      <button className="btn btn-solid btn-wide" disabled={busy}>{busy ? "Unlocking…" : "Unlock and save"}</button>
      <p className="small muted" style={{ lineHeight: 1.7, margin: 0 }}>Lost your recovery key too? Then your entries can&apos;t be decrypted by anyone — that&apos;s what keeps them private.</p>
    </form>
  );
}

export function NotConfigured() {
  return (
    <div className="medium center">
      <h1 className="h1">Almost there</h1>
      <p className="small muted" style={{ lineHeight: 1.8 }}>This copy of Journal Keeper isn&apos;t connected to a database yet. Add the Supabase keys described in SETUP.md and redeploy.</p>
    </div>
  );
}
