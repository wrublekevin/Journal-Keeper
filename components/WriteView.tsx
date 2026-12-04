"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addDays, addYears, formatLong } from "@/lib/dates";
import { PROMPTS, nextPrompt, promptForDate } from "@/lib/prompts";
import { ArrowRight, ChevronLeft, ChevronRight, CloseIcon } from "./icons";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

const FADE_KEYSTROKES = 25;

interface Props {
  date: string;
  today: string;
  text: string;
  entries: Record<string, string>;
  saveStatus: SaveStatus;
  focusMode: boolean;
  night: boolean;
  onChange: (text: string) => void;
  onDate: (date: string) => void;
  onSubmit: () => void;
  /** Called once the send-off animation finishes. */
  onKeep: () => void;
  /** The entry is put away: show the closed state instead of the text. */
  closed: boolean;
  onReopen: () => void;
  /** Tomorrow's question, written when the last entry was put away. */
  followup?: string | null;
  onToggleNight: () => void;
  onFadeChange: (opacity: number) => void;
}

export default function WriteView(p: Props) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [typed, setTyped] = useState(0);
  const [focused, setFocused] = useState(false);
  const [promptIdx, setPromptIdx] = useState(-1);
  const [otdOpen, setOtdOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const fade = p.focusMode ? Math.max(0, 1 - typed / FADE_KEYSTROKES) : 1;
  useEffect(() => p.onFadeChange(fade), [fade]); // eslint-disable-line react-hooks/exhaustive-deps

  // Grow the box with the writing instead of scrolling inside it.
  // Measuring means briefly collapsing the box, which makes some browsers
  // (Safari especially) snap the page toward the top. Hold the page height
  // and scroll position steady while measuring, then keep the line being
  // typed above the bottom bar.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const holder = el.parentElement as HTMLElement | null;
    const y = window.scrollY;
    if (holder) holder.style.minHeight = `${holder.offsetHeight}px`;
    el.style.height = "auto";
    el.style.height = `${Math.max(360, el.scrollHeight + 2)}px`;
    if (holder) holder.style.minHeight = "";
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);

    if (document.activeElement === el && el.selectionEnd >= el.value.length - 1) {
      const limit = window.innerHeight - 120; // space taken by the bottom bar
      const bottom = el.getBoundingClientRect().bottom;
      if (bottom > limit) window.scrollBy(0, bottom - limit);
    }
  }, [p.text, p.date]);

  // Reset per-day state when moving between days.
  useEffect(() => {
    setTyped(0);
    setPromptIdx(-1);
    setOtdOpen(false);
    setLeaving(false);
  }, [p.date]);

  // Scrolling up brings everything back.
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY < 0) setTyped(0);
    };
    let lastY = window.scrollY;
    const onScroll = () => {
      if (window.scrollY < lastY - 4) setTyped(0);
      lastY = window.scrollY;
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const yearAgo = addYears(p.date, -1);
  const yearAgoText = p.entries[yearAgo]?.trim() ? p.entries[yearAgo] : null;
  const words = p.text.trim() ? p.text.trim().split(/\s+/).length : 0;
  const atToday = p.date >= p.today;

  const border = focused ? `rgba(17,17,17,${fade.toFixed(2)})` : typed > 0 && p.focusMode ? `rgba(207,207,207,${fade.toFixed(2)})` : "#cfcfcf";
  const ring = focused ? `0 0 0 1px rgba(17,17,17,${fade.toFixed(2)})` : "none";

  const status = p.saveStatus === "saving"
      ? `${words} words · Saving…`
      : p.saveStatus === "error"
        ? `${words} words · Not saved — retrying`
        : `${words} words · Autosaved · Encrypted`;

  return (
    <>
      <main className="page">
        <div className="daterow fade" style={{ opacity: fade }}>
          <button className="iconbtn arrow" aria-label="Previous day" onClick={() => p.onDate(addDays(p.date, -1))}><ChevronLeft /></button>
          <h1 className="datelabel">{formatLong(p.date)}</h1>
          <button className="iconbtn arrow" aria-label="Next day" disabled={atToday} onClick={() => p.onDate(addDays(p.date, 1))}><ChevronRight /></button>
        </div>

        {yearAgoText && (
          <div className="otd fade" style={{ opacity: fade }}>
            <button className="textlink underline muted" onClick={() => setOtdOpen(!otdOpen)}>{otdOpen ? "Hide a year ago today" : "A year ago today ›"}</button>
            {otdOpen && (
              <div className="otd-box">
                <div className="label">{formatLong(yearAgo)}</div>
                <div className="journal" style={{ fontSize: 17, lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{yearAgoText}</div>
              </div>
            )}
          </div>
        )}

        {p.closed && (
          <div className="kept">
            <div className="label">Kept</div>
            <p className="kept-line">{p.date === p.today ? "Tonight’s entry is saved and encrypted." : "This entry is closed."}</p>
            <div className="label" style={{ letterSpacing: "0.14em" }}>{words} words</div>
            <button className="btn" onClick={p.onReopen}>Open entry</button>
          </div>
        )}

        {!p.closed && promptIdx >= 0 && (
          <div className="prompt">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div className="label">Prompt</div>
              <div style={{ fontSize: 15, lineHeight: 1.5, letterSpacing: "0.1em" }}>{PROMPTS[promptIdx]}</div>
            </div>
            <button className="iconbtn" aria-label="Dismiss prompt" onClick={() => setPromptIdx(-1)}><CloseIcon /></button>
          </div>
        )}

        {!p.closed && (<>
        <label htmlFor="entry" className="sr-only">Entry for {formatLong(p.date)}</label>
        <textarea
          id="entry"
          ref={box}
          className={`entry journal${leaving ? " leaving" : ""}`}
          readOnly={leaving}
          autoFocus
          placeholder={promptIdx >= 0 ? "Start writing…" : p.followup || PROMPTS[promptForDate(p.date)]}
          value={p.text}
          style={{ borderColor: border, boxShadow: ring }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setTyped(0);
          }}
          onChange={(e) => {
            p.onChange(e.target.value);
            setTyped((t) => Math.min(60, t + 1));
          }}
        />

        <div className="bottombar">
          <div className="bottombar-left fade" style={{ opacity: leaving ? 0 : fade }}>
            <button className="btn" onClick={() => setPromptIdx(nextPrompt(promptIdx < 0 ? promptForDate(p.date) : promptIdx))}>Prompt</button>
            <div className="label" style={{ letterSpacing: "0.16em" }} aria-live="polite">{status}</div>
          </div>
          <button
            className="submit"
            aria-label="Finish and put away this entry"
            disabled={leaving}
            onClick={() => {
              p.onSubmit();
              navigator.vibrate?.(12); // a light tap on phones that support it
              box.current?.blur();
              setPromptIdx(-1);
              setLeaving(true);
              setTimeout(() => {
                setLeaving(false);
                setTyped(0);
                window.scrollTo(0, 0);
                p.onKeep();
              }, 1000);
            }}
          >
            <ArrowRight />
          </button>
        </div>
        </>)}
      </main>

      <div className="nightdock fade" style={{ opacity: fade }}>
        <button className="switch" role="switch" aria-checked={p.night} aria-label="Night mode" onClick={p.onToggleNight}><span /></button>
        <span className="label" style={{ fontSize: 10, letterSpacing: "0.22em" }}>Night</span>
      </div>
    </>
  );
}
