"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  createKeyBundle,
  deriveAuthPassword,
  generateRecoveryKey,
  rewrapForPassword,
  rewrapForRecoveryKey,
  toSessionKey,
  unlockWithPassword,
  unlockWithRecoveryKey,
} from "@/lib/crypto";
import { addDays, entryDateFor, formatLong } from "@/lib/dates";
import * as J from "@/lib/journal";
import { clearDeviceKeys, loadDeviceKey, saveDeviceKey } from "@/lib/keystore";
import { isConfigured, supabase } from "@/lib/supabase";
import { CheckEmail, LogIn, NotConfigured, ResetWithRecoveryKey, ShowRecoveryKey, SignUp } from "@/components/AuthScreens";
import { CalendarView, ReaderCard } from "@/components/CalendarView";
import SearchView from "@/components/SearchView";
import SettingsView from "@/components/SettingsView";
import ThemesView from "@/components/ThemesView";
import QuotesView from "@/components/QuotesView";
import WriteView, { type SaveStatus } from "@/components/WriteView";
import { CloseIcon, LockIcon, MenuIcon } from "@/components/icons";

type Phase = "loading" | "config" | "signup" | "checkEmail" | "login" | "unlock" | "showRecovery" | "reset" | "app";
type View = "write" | "calendar" | "search" | "quotes" | "themes" | "settings";

const SAVE_DELAY_MS = 1200;

// Which days have been "put away" with the → button, remembered on this device
// so a finished entry never sits open on the screen after a reload.
const closedKey = (userId: string) => `jk:closed:${userId}`;
function loadClosed(userId: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(closedKey(userId)) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function storeClosed(userId: string, dates: Set<string>) {
  try {
    localStorage.setItem(closedKey(userId), JSON.stringify([...dates].sort().slice(-120)));
  } catch {
    /* private mode: fine, it just won't persist */
  }
}

function friendly(e: unknown): Error {
  const m = e instanceof Error ? e.message : String(e);
  if (/invalid login credentials/i.test(m)) return new Error("That email and password don't match.");
  if (/email not confirmed/i.test(m)) return new Error("Confirm your email first — check your inbox for the link.");
  if (/already registered|already exists/i.test(m)) return new Error("There's already an account with that email. Try logging in.");
  if (/operationerror|decrypt|unwrap/i.test(m) || (e instanceof DOMException && e.name === "OperationError"))
    return new Error("That password doesn't unlock this journal.");
  if (/rate limit/i.test(m)) return new Error("Too many tries. Wait a minute and try again.");
  return e instanceof Error ? e : new Error(m);
}

export default function Home() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [dek, setDek] = useState<CryptoKey | null>(null);
  const [entries, setEntries] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<J.Settings>(J.DEFAULT_SETTINGS);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState("");
  const [view, setView] = useState<View>("write");
  const [menuOpen, setMenuOpen] = useState(false);
  const [reader, setReader] = useState<string | null>(null);
  const [writeDate, setWriteDate] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [fade, setFade] = useState(1);
  const [now, setNow] = useState(() => new Date());
  const [closedDates, setClosedDates] = useState<Set<string>>(new Set());
  const [reflections, setReflections] = useState<Record<string, J.Reflection>>({});
  const [followup, setFollowup] = useState<{ date: string; question: string } | null>(null);
  const [landed, setLanded] = useState(false);
  const [quotes, setQuotes] = useState<Record<string, J.Quote[]>>({});
  const quotesRef = useRef(quotes);
  quotesRef.current = quotes;
  const [opened, setOpened] = useState<Set<string>>(new Set());

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const latest = useRef(entries);
  latest.current = entries;

  const today = entryDateFor(now, settings.cutoffHour);

  // Night mode: follow the device unless the writer picked On or Off.
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const night = settings.theme === "on" || (settings.theme === "auto" && systemDark);
  const activeDate = writeDate ?? today;

  // Keep "today" current, so the page rolls over at the cutoff hour.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  // Night mode applies to the whole page.
  useEffect(() => {
    document.documentElement.classList.toggle("night", phase === "app" ? night : systemDark);
  }, [night, systemDark, phase]);

  // ---------- opening the journal ----------
  const openJournal = useCallback(async (u: User, key: CryptoKey) => {
    const [s, e] = await Promise.all([J.fetchSettings(u.id), J.loadEntries(u.id, key)]);
    const day = entryDateFor(new Date(), s.cutoffHour);
    const [refl, fu] = s.ai
      ? await Promise.all([J.loadReflections(u.id, key).catch(() => ({})), J.loadFollowup(u.id, key, day).catch(() => null)])
      : [{}, null];
    setReflections(refl);
    setQuotes(await J.loadQuotes(u.id, key).catch(() => ({})));
    setFollowup(fu ? { date: day, question: fu } : null);
    setUser(u);
    setDek(key);
    setSettings(s);
    setEntries(e);
    setClosedDates(loadClosed(u.id));
    setOpened(new Set());
    setWriteDate(null);
    setView("write");
    setPhase("app");
  }, []);

  useEffect(() => {
    if (!isConfigured) {
      setPhase("config");
      return;
    }
    const sb = supabase();
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session?.user) {
        setUser(session.user);
        setPhase("reset");
      }
    });
    (async () => {
      const { data } = await sb.auth.getSession();
      const u = data.session?.user;
      if (!u) return setPhase((p) => (p === "reset" ? p : "login"));
      setUser(u);
      const key = await loadDeviceKey(u.id);
      if (key) {
        try {
          await openJournal(u, key);
          return;
        } catch {
          await clearDeviceKeys();
        }
      }
      setPhase((p) => (p === "reset" ? p : "unlock"));
    })();
    return () => sub.subscription.unsubscribe();
  }, [openJournal]);

  // ---------- account flows ----------
  const setUpKeys = async (u: User, password: string, keep: boolean) => {
    const rk = generateRecoveryKey();
    const { bundle, key } = await createKeyBundle(password, rk);
    await J.insertKeyBundle(u.id, bundle);
    if (keep) await saveDeviceKey(u.id, key);
    setUser(u);
    setDek(key);
    setRecoveryKey(rk);
    setPhase("showRecovery");
  };

  const signUp = async (email: string, password: string) => {
    try {
      const authPassword = await deriveAuthPassword(email, password);
      const { data, error } = await supabase().auth.signUp({
        email,
        password: authPassword,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      if (data.session && data.user) await setUpKeys(data.user, password, true);
      else {
        setPendingEmail(email);
        setPhase("checkEmail");
      }
    } catch (e) {
      throw friendly(e);
    }
  };

  const logIn = async (email: string, password: string, keep: boolean) => {
    try {
      const authPassword = await deriveAuthPassword(email, password);
      const { data, error } = await supabase().auth.signInWithPassword({ email, password: authPassword });
      if (error) throw error;
      const u = data.user;
      const bundle = await J.fetchKeyBundle(u.id);
      if (!bundle) return await setUpKeys(u, password, keep); // first login after confirming email
      const key = await unlockWithPassword(bundle, password);
      if (keep) await saveDeviceKey(u.id, key);
      await openJournal(u, key);
    } catch (e) {
      throw friendly(e);
    }
  };

  const unlock = async (_email: string, password: string, keep: boolean) => {
    if (!user) return;
    try {
      const bundle = await J.fetchKeyBundle(user.id);
      if (!bundle) return await setUpKeys(user, password, keep);
      const key = await unlockWithPassword(bundle, password);
      if (keep) await saveDeviceKey(user.id, key);
      await openJournal(user, key);
    } catch (e) {
      throw friendly(e);
    }
  };

  const forgot = async (email: string) => {
    const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    if (error) throw friendly(error);
  };

  const resetPassword = async (rk: string, password: string) => {
    if (!user?.email) throw new Error("Open the link from your email again.");
    const bundle = await J.fetchKeyBundle(user.id);
    if (!bundle) throw new Error("No journal found for this account.");
    let dekX: CryptoKey;
    try {
      dekX = await unlockWithRecoveryKey(bundle, rk, true);
    } catch {
      throw new Error("That recovery key doesn't unlock this journal.");
    }
    const { error } = await supabase().auth.updateUser({ password: await deriveAuthPassword(user.email, password) });
    if (error) throw friendly(error);
    await J.updateKeyBundle(user.id, await rewrapForPassword(dekX, password));
    const key = await toSessionKey(dekX);
    await saveDeviceKey(user.id, key);
    window.history.replaceState(null, "", window.location.pathname);
    await openJournal(user, key);
  };

  const changePassword = async (current: string, next: string) => {
    if (!user?.email) return;
    const bundle = await J.fetchKeyBundle(user.id);
    if (!bundle) throw new Error("No journal found for this account.");
    let dekX: CryptoKey;
    try {
      dekX = await unlockWithPassword(bundle, current, true);
    } catch {
      throw new Error("Your current password isn't right.");
    }
    const { error } = await supabase().auth.updateUser({ password: await deriveAuthPassword(user.email, next) });
    if (error) throw friendly(error);
    await J.updateKeyBundle(user.id, await rewrapForPassword(dekX, next));
  };

  const newRecoveryKey = async (current: string) => {
    if (!user) throw new Error("Not signed in.");
    const bundle = await J.fetchKeyBundle(user.id);
    if (!bundle) throw new Error("No journal found for this account.");
    let dekX: CryptoKey;
    try {
      dekX = await unlockWithPassword(bundle, current, true);
    } catch {
      throw new Error("Your password isn't right.");
    }
    const rk = generateRecoveryKey();
    await J.updateKeyBundle(user.id, await rewrapForRecoveryKey(dekX, rk));
    return rk;
  };

  // ---------- saving ----------
  const saveNow = useCallback(
    async (date: string) => {
      const t = timers.current.get(date);
      if (t) clearTimeout(t);
      timers.current.delete(date);
      if (!user || !dek) return;
      setSaveStatus("saving");
      try {
        await J.saveEntry(user.id, dek, date, latest.current[date] ?? "");
        if (timers.current.size === 0) setSaveStatus("saved");
      } catch {
        setSaveStatus("error");
        timers.current.set(date, setTimeout(() => saveNow(date), 5000));
      }
    },
    [user, dek],
  );

  const flushAll = useCallback(() => {
    for (const date of [...timers.current.keys()]) void saveNow(date);
  }, [saveNow]);

  const onType = (text: string) => {
    const date = activeDate;
    // A day you're writing in stays open until you put it away.
    setOpened((o) => (o.has(date) ? o : new Set(o).add(date)));
    setEntries((e) => ({ ...e, [date]: text }));
    latest.current = { ...latest.current, [date]: text };
    const t = timers.current.get(date);
    if (t) clearTimeout(t);
    timers.current.set(date, setTimeout(() => saveNow(date), SAVE_DELAY_MS));
    setSaveStatus("saving");
  };

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flushAll();
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (timers.current.size > 0) {
        flushAll();
        e.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [flushAll]);

  // ---------- settings, lock, export ----------
  const updateSettings = (s: J.Settings) => {
    setSettings(s);
    if (user) J.saveSettings(user.id, s).catch(() => {});
  };

  const lockNow = async () => {
    flushAll();
    await clearDeviceKeys();
    setDek(null);
    setEntries({});
    setOpened(new Set());
    setMenuOpen(false);
    setReader(null);
    setPhase("unlock");
  };

  const signOut = async () => {
    flushAll();
    await clearDeviceKeys();
    await supabase().auth.signOut();
    setUser(null);
    setDek(null);
    setEntries({});
    setPhase("login");
  };

  const deleteAccount = async (password: string) => {
    if (!user) return;
    const bundle = await J.fetchKeyBundle(user.id);
    if (!bundle) throw new Error("No journal found for this account.");
    try {
      await unlockWithPassword(bundle, password);
    } catch {
      throw new Error("Your password isn't right.");
    }
    for (const t of timers.current.values()) clearTimeout(t);
    timers.current.clear();
    await J.deleteAccount();
    await clearDeviceKeys();
    await supabase().auth.signOut().catch(() => {});
    setUser(null);
    setDek(null);
    setEntries({});
    setPhase("signup");
  };

  const sortedEntries = () =>
    Object.keys(latest.current)
      .filter((d) => latest.current[d]?.trim())
      .sort()
      .map((d) => ({ date: d, text: latest.current[d] }));

  const exportTxt = () => {
    const body = sortedEntries()
      .map((e) => `${formatLong(e.date).toUpperCase()}\n\n${e.text.trim()}\n`)
      .join("\n— — —\n\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `journal-${today}.txt` });
    a.click();
    URL.revokeObjectURL(url);
  };

  const printAll = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const items = sortedEntries()
      .map((e) => `<section><h2>${esc(formatLong(e.date))}</h2><p>${esc(e.text.trim()).replace(/\n/g, "<br>")}</p></section>`)
      .join("");
    w.document.write(
      `<!doctype html><title>Journal</title><style>body{font-family:Georgia,serif;max-width:640px;margin:48px auto;padding:0 24px;color:#111}h2{font:12px/1 Helvetica,Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;margin:40px 0 12px}p{font-size:13pt;line-height:1.6;margin:0}section{break-inside:avoid-page}</style>${items}`,
    );
    w.document.close();
    w.focus();
    w.print();
  };

  // ---------- render ----------
  if (phase === "loading") return <div className="narrow center label">Loading…</div>;
  if (phase === "config") return <NotConfigured />;

  const inApp = phase === "app" && user && dek;
  const go = (v: View) => {
    if (view === "write") flushAll();
    setView(v);
    setMenuOpen(false);
    if (v === "write") setWriteDate(null);
    window.scrollTo(0, 0);
  };
  const hasText = Boolean(entries[activeDate]?.trim());
  const isClosed = hasText && !opened.has(activeDate) && (activeDate !== today || closedDates.has(activeDate));
  const chrome = view === "write" && !isClosed ? fade : 1;
  // When an entry is put away: a one-line gist for the calendar, the names
  // mentioned, and a follow-up question for tomorrow. Runs in the background.
  const reflectOn = async (date: string) => {
    if (!user || !dek || !settings.ai) return;
    const text = latest.current[date];
    if (!text?.trim()) return;
    try {
      const { data } = await supabase().auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const recent = Object.keys(reflections)
        .filter((d) => d < date)
        .sort()
        .slice(-5)
        .map((d) => ({ date: d, gist: reflections[d].gist }));
      const res = await fetch("/api/reflect", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ date, text, recent }),
      });
      if (!res.ok) return;
      const { reflection } = (await res.json()) as {
        reflection: { gist: string; people: string[]; followup: string; quotes: { text: string; source: string }[] };
      };
      const next = addDays(date, 1);
      await J.storeReflection(user.id, dek, date, { gist: reflection.gist, people: reflection.people }, reflection.followup ? { date: next, question: reflection.followup } : null);
      setReflections((r) => ({ ...r, [date]: { gist: reflection.gist, people: reflection.people } }));

      // Quotes found in the entry replace earlier automatic ones for that day;
      // quotes added by hand are kept.
      const manual = (quotesRef.current[date] ?? []).filter((q) => q.manual);
      const found = (reflection.quotes ?? [])
        .filter((q) => !manual.some((m) => m.text === q.text))
        .map((q) => ({ id: crypto.randomUUID(), text: q.text, source: q.source }));
      const prevAuto = (quotesRef.current[date] ?? []).filter((q) => !q.manual);
      if (found.length || prevAuto.length) await setQuotesFor(date, [...manual, ...found]);
    } catch {
      /* the gist is a nicety; never get in the way */
    }
  };

  const setQuotesFor = async (date: string, list: J.Quote[]) => {
    if (!user || !dek) return;
    await J.saveQuotes(user.id, dek, date, list);
    setQuotes((all) => {
      const next = { ...all };
      if (list.length) next[date] = list;
      else delete next[date];
      return next;
    });
  };

  const keep = (date: string) => {
    if (!user) return;
    setLanded(true);
    setTimeout(() => setLanded(false), 1800);
    const next = new Set(closedDates).add(date);
    setClosedDates(next);
    storeClosed(user.id, next);
    setOpened((o) => {
      const n = new Set(o);
      n.delete(date);
      return n;
    });
    setFade(1);
  };

  return (
    <>
      <div className="topbar">
        <div style={{ width: 44, height: 44 }}>
          {inApp && (
            <button className={`iconbtn menubtn${landed ? " landed" : ""}`} aria-label="Open menu" onClick={() => setMenuOpen(true)}>
              <MenuIcon />
              <span className="landing-dot keep-color" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="wordmark fade" style={{ opacity: chrome }}>Journal Keeper</div>
        <div className="spacer44 fade" style={{ opacity: chrome }} title="End-to-end encrypted"><LockIcon color="#6b6b6b" /></div>
      </div>

      {phase === "signup" && <SignUp onSubmit={signUp} onLogin={() => setPhase("login")} />}
      {phase === "checkEmail" && <CheckEmail email={pendingEmail} onLogin={() => setPhase("login")} />}
      {phase === "login" && <LogIn onSubmit={logIn} onForgot={forgot} onSignUp={() => setPhase("signup")} />}
      {phase === "unlock" && <LogIn defaultEmail={user?.email} emailLocked onSubmit={unlock} onForgot={forgot} />}
      {phase === "reset" && <ResetWithRecoveryKey onSubmit={resetPassword} />}
      {phase === "showRecovery" && recoveryKey && user && dek && (
        <ShowRecoveryKey recoveryKey={recoveryKey} onDone={() => { setRecoveryKey(null); openJournal(user, dek); }} />
      )}

      {inApp && view === "write" && (
        <WriteView
          date={activeDate}
          today={today}
          text={entries[activeDate] ?? ""}
          entries={entries}
          saveStatus={saveStatus}
          focusMode={settings.focus}
          night={night}
          onChange={onType}
          onDate={(d) => { flushAll(); setWriteDate(d === today ? null : d); }}
          onSubmit={() => {
            const d = activeDate;
            saveNow(d).then(() => reflectOn(d));
          }}
          followup={followup && followup.date === activeDate && activeDate === today ? followup.question : null}
          onKeep={() => keep(activeDate)}
          closed={isClosed}
          onReopen={() => setOpened((o) => new Set(o).add(activeDate))}
          onToggleNight={() => updateSettings({ ...settings, theme: night ? "off" : "on" })}
          onFadeChange={setFade}
        />
      )}
      {inApp && view === "calendar" && <CalendarView today={today} entries={entries} reflections={reflections} onOpen={setReader} />}
      {inApp && view === "search" && (
        <SearchView userId={user.id} dek={dek} entries={entries} aiEnabled={settings.ai} onOpen={setReader} onSettings={() => go("settings")} />
      )}
      {inApp && view === "quotes" && (
        <QuotesView
          quotes={quotes}
          today={today}
          aiEnabled={settings.ai}
          onOpen={setReader}
          onAdd={(date, text, source) => setQuotesFor(date, [...(quotes[date] ?? []), { id: crypto.randomUUID(), text, source, manual: true }])}
          onRemove={(date, id) => setQuotesFor(date, (quotes[date] ?? []).filter((q) => q.id !== id))}
        />
      )}
      {inApp && view === "themes" && <ThemesView userId={user.id} dek={dek} entries={entries} today={today} aiEnabled={settings.ai} onOpen={setReader} onSettings={() => go("settings")} />}
      {inApp && view === "settings" && (
        <SettingsView
          email={user.email ?? ""}
          settings={settings}
          onSettings={updateSettings}
          onExport={exportTxt}
          onPrint={printAll}
          onChangePassword={changePassword}
          onNewRecoveryKey={newRecoveryKey}
          onSignOut={signOut}
          onDeleteAccount={deleteAccount}
        />
      )}

      {inApp && reader && (
        <ReaderCard
          date={reader}
          entries={entries}
          today={today}
          onDate={setReader}
          onClose={() => setReader(null)}
          onEdit={(d) => { setReader(null); setOpened((o) => new Set(o).add(d)); setView("write"); setWriteDate(d === today ? null : d); }}
        />
      )}

      {inApp && menuOpen && (
        <>
          <button className="backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
          <nav className="drawer" aria-label="Main">
            <button className="iconbtn" aria-label="Close menu" style={{ marginBottom: 28 }} onClick={() => setMenuOpen(false)}><CloseIcon size={16} /></button>
            {(["write", "calendar", "search", "quotes", "themes"] as View[]).map((v) => (
              <button key={v} className="navitem" aria-current={view === v ? "page" : undefined} onClick={() => go(v)}>
                {v === "write" ? "Today" : v}
              </button>
            ))}
            <div style={{ flexGrow: 1 }} />
            <div style={{ borderTop: "1px solid var(--rule)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 2 }}>
              <button className="navsub" onClick={() => go("settings")}>Settings</button>
              <button className="navsub" onClick={lockNow}><LockIcon size={13} />Lock now</button>
            </div>
          </nav>
        </>
      )}
    </>
  );
}
