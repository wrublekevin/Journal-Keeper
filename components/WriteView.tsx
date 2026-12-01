"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addDays, addYears, formatLong } from "@/lib/dates";
import { PROMPTS, nextPrompt } from "@/lib/prompts";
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
  onToggleNight: () => void;
  onFadeChange: (opacity: number) => void;
}

export default function WriteView(p: Props) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [typed, setTyped] = useState(0);
  const [focused, setFocused] = useState(false);
  const [promptIdx, setPromptIdx] = useState(-1);
  const [otdOpen, setOtdOpen] = useState(false);
  const [kept, setKept] = useState(false);

  const fade = p.focusMode ? Math.max(0, 1 - typed / FADE_KEYSTROKES) : 1;
  useEffect(() => p.onFadeChange(fade), [fade]); // eslint-disable-line react-hooks/exhaustive-deps

  // Grow the box with the writing instead of scrolling inside it.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(360, el.scrollHeight + 2)}px`;
  }, [p.text, p.date]);

  // Reset per-day state when moving between days.
  useEffect(() => {
    setTyped(0);
    setPromptIdx(-1);
    setOtdOpen(false);
    setKept(false);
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

  const status = kept
    ? "Entry kept · See you tomorrow"
    : p.saveStatus === "saving"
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

        {promptIdx >= 0 && (
          <div className="prompt">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div className="label">Prompt</div>
              <div style={{ fontSize: 15, lineHeight: 1.5, letterSpacing: "0.1em" }}>{PROMPTS[promptIdx]}</div>
            </div>
            <button className="iconbtn" aria-label="Dismiss prompt" onClick={() => setPromptIdx(-1)}><CloseIcon /></button>
          </div>
        )}

        <label htmlFor="entry" className="sr-only">Entry for {formatLong(p.date)}</label>
        <textarea
          id="entry"
          ref={box}
          className="entry journal"
          autoFocus
          placeholder="Start writing…"
          value={p.text}
          style={{ borderColor: border, boxShadow: ring }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setTyped(0);
          }}
          onChange={(e) => {
            p.onChange(e.target.value);
            setKept(false);
            setTyped((t) => Math.min(60, t + 1));
          }}
        />

        <div className="bottombar">
          <div className="bottombar-left fade" style={{ opacity: fade }}>
            <button className="btn" onClick={() => setPromptIdx(nextPrompt(promptIdx))}>Prompt</button>
            <div className="label" style={{ letterSpacing: "0.16em" }} aria-live="polite">{status}</div>
          </div>
          <button
            className="submit"
            aria-label="Finish tonight's entry"
            onClick={() => {
              p.onSubmit();
              setKept(true);
              setTyped(0);
              box.current?.blur();
            }}
          >
            <ArrowRight />
          </button>
        </div>
      </main>

      <div className="nightdock fade" style={{ opacity: fade }}>
        <button className="switch" role="switch" aria-checked={p.night} aria-label="Night mode" onClick={p.onToggleNight}><span /></button>
        <span className="label" style={{ fontSize: 10, letterSpacing: "0.22em" }}>Night</span>
      </div>
    </>
  );
}
