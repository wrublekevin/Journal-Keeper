"use client";

import { useState } from "react";
import type { Settings } from "@/lib/journal";
import { ShowRecoveryKey } from "./AuthScreens";

const HOURS = [0, 1, 2, 3, 4, 5, 6];
const hourLabel = (h: number) => `${h === 0 ? 12 : h}:00 AM`;

interface Props {
  email: string;
  settings: Settings;
  onSettings: (s: Settings) => void;
  onExport: () => void;
  onPrint: () => void;
  onChangePassword: (current: string, next: string) => Promise<void>;
  onNewRecoveryKey: (current: string) => Promise<string>;
  onSignOut: () => void;
}

export default function SettingsView(p: Props) {
  const [open, setOpen] = useState<"password" | "recovery" | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [next2, setNext2] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [newKey, setNewKey] = useState<string | null>(null);

  const reset = () => {
    setOpen(null);
    setCurrent("");
    setNext("");
    setNext2("");
    setBusy(false);
  };
  const toggle = (k: keyof Settings) => p.onSettings({ ...p.settings, [k]: !p.settings[k] });

  if (newKey) return <ShowRecoveryKey recoveryKey={newKey} step={false} onDone={() => { setNewKey(null); setMsg({ ok: "New recovery key saved. The old one no longer works." }); }} />;

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next.length < 10) return setMsg({ error: "Use at least 10 characters." });
    if (next !== next2) return setMsg({ error: "The new passwords don't match." });
    setBusy(true);
    try {
      await p.onChangePassword(current, next);
      reset();
      setMsg({ ok: "Password changed." });
    } catch (err) {
      setBusy(false);
      setMsg({ error: err instanceof Error ? err.message : "Couldn't change the password." });
    }
  };

  const submitRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const k = await p.onNewRecoveryKey(current);
      reset();
      setMsg({});
      setNewKey(k);
    } catch (err) {
      setBusy(false);
      setMsg({ error: err instanceof Error ? err.message : "Couldn't make a new key." });
    }
  };

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ").replace("/", " / ");

  return (
    <main className="settings">
      <h1 className="h1" style={{ marginBottom: 24 }}>Settings</h1>
      {msg.ok && <div className="note" style={{ marginBottom: 16 }}>{msg.ok}</div>}

      <div className="setrow first">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label htmlFor="cutoff" style={{ fontSize: 13, letterSpacing: "0.14em" }}>New day starts at</label>
          <div className="help">Writing after midnight counts toward the night before until this time.</div>
        </div>
        <select id="cutoff" value={p.settings.cutoffHour} onChange={(e) => p.onSettings({ ...p.settings, cutoffHour: Number(e.target.value) })}>
          {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
        </select>
      </div>

      <Toggle label="Night mode" help="White on black. Easier on the eyes late at night." on={p.settings.night} onFlip={() => toggle("night")} />
      <Toggle label="Focus mode" help="Everything but your words fades as you type. Scroll up to bring it back." on={p.settings.focus} onFlip={() => toggle("focus")} />

      <div className="setrow">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 13, letterSpacing: "0.14em" }}>Export your journal</div>
          <div className="help">Every entry, decrypted on this device. Your backup.</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-sm" onClick={p.onExport}>.TXT</button>
          <button className="btn btn-sm" onClick={p.onPrint}>Print / PDF</button>
        </div>
      </div>

      <div className="setrow">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 13, letterSpacing: "0.14em" }}>Password</div>
          <div className="help">Changing it re-locks your journal with the new password.</div>
        </div>
        <button className="btn btn-sm" onClick={() => { reset(); setMsg({}); setOpen(open === "password" ? null : "password"); }}>Change</button>
        {open === "password" && (
          <form className="inlineform" onSubmit={submitPassword}>
            <div className="field"><label htmlFor="cp-cur">Current password</label><input id="cp-cur" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
            <div className="field"><label htmlFor="cp-new">New password</label><input id="cp-new" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} /></div>
            <div className="field"><label htmlFor="cp-new2">Confirm new password</label><input id="cp-new2" type="password" autoComplete="new-password" required value={next2} onChange={(e) => setNext2(e.target.value)} /></div>
            {msg.error && <div className="error" role="alert">{msg.error}</div>}
            <button className="btn btn-solid" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
          </form>
        )}
      </div>

      <div className="setrow">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 13, letterSpacing: "0.14em" }}>Recovery key</div>
          <div className="help">Lost it? Make a new one. The old key stops working.</div>
        </div>
        <button className="btn btn-sm" onClick={() => { reset(); setMsg({}); setOpen(open === "recovery" ? null : "recovery"); }}>New key</button>
        {open === "recovery" && (
          <form className="inlineform" onSubmit={submitRecovery}>
            <div className="field"><label htmlFor="rk-cur">Current password</label><input id="rk-cur" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} /></div>
            {msg.error && <div className="error" role="alert">{msg.error}</div>}
            <button className="btn btn-solid" disabled={busy}>{busy ? "Working…" : "Make a new recovery key"}</button>
          </form>
        )}
      </div>

      <div className="setrow">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 13, letterSpacing: "0.14em" }}>Time zone</div>
          <div className="help">Set from this device.</div>
        </div>
        <div className="small">{tz}</div>
      </div>

      <div className="setrow" style={{ borderBottom: "1px solid var(--rule)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ fontSize: 13, letterSpacing: "0.14em" }}>Account</div>
          <div className="help"><span className="journal">{p.email}</span></div>
        </div>
        <button className="btn btn-sm" onClick={p.onSignOut}>Sign out</button>
      </div>
    </main>
  );
}

function Toggle({ label, help, on, onFlip }: { label: string; help: string; on: boolean; onFlip: () => void }) {
  return (
    <div className="setrow">
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 13, letterSpacing: "0.14em" }}>{label}</div>
        <div className="help">{help}</div>
      </div>
      <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={onFlip}><span /></button>
    </div>
  );
}
