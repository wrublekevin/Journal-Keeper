"use client";

import { useEffect, useMemo, useState } from "react";
import { MONTHS_SHORT, daysInMonth, formatLong, toISODate } from "@/lib/dates";
import { ChevronLeft, ChevronRight, CloseIcon } from "./icons";

export function CalendarView({
  today,
  entries,
  reflections,
  onOpen,
}: {
  today: string;
  entries: Record<string, string>;
  reflections: Record<string, { gist: string }>;
  onOpen: (date: string) => void;
}) {
  // The year draws itself in, month by month, the first time it's opened each day.
  const [drawing, setDrawing] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem("jk:drawn") !== today) {
        setDrawing(true);
        localStorage.setItem("jk:drawn", today);
      }
    } catch {
      /* ignore */
    }
  }, [today]);
  const thisYear = Number(today.slice(0, 4));
  const firstYear = useMemo(() => {
    const years = Object.keys(entries).map((d) => Number(d.slice(0, 4)));
    return Math.min(thisYear, ...years);
  }, [entries, thisYear]);
  const [year, setYear] = useState(thisYear);
  // The first day with writing. Days before it aren't "skipped" — the journal didn't exist yet.
  const startDate = useMemo(
    () => Object.keys(entries).filter((d) => entries[d]?.trim()).sort()[0] ?? today,
    [entries, today],
  );

  let written = 0;
  let soFar = 0;
  const months = MONTHS_SHORT.map((label, m) => {
    const days = [];
    for (let d = 1; d <= daysInMonth(year, m); d++) {
      const iso = toISODate(new Date(year, m, d, 12));
      const isToday = iso === today;
      const future = iso > today;
      const has = Boolean(entries[iso]?.trim());
      const before = !has && !isToday && iso < startDate;
      if (!future && !before) soFar++;
      if (has) written++;
      const kind = isToday ? "today keep-color" : future ? "ahead" : has ? "written" : before ? "before" : "skipped";
      const gist = reflections[iso]?.gist;
      const tip = isToday ? (gist ? `Today · ${gist}` : "Today") : future ? "" : has ? gist || "Entry written" : before ? "Before you started journaling" : "No entry";
      days.push({ iso, d, kind, future, has, isToday, tip });
    }
    return { label, days };
  });

  return (
    <main className="year">
      <div className="yearhead">
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button className="iconbtn arrow" aria-label="Previous year" disabled={year <= firstYear} onClick={() => setYear(year - 1)}><ChevronLeft h={14} /></button>
          <h1 className="h1">{year}</h1>
          <button className="iconbtn arrow" aria-label="Next year" disabled={year >= thisYear} onClick={() => setYear(year + 1)}><ChevronRight h={14} /></button>
        </div>
        <div className="label" style={{ letterSpacing: "0.16em" }}>{written} of {soFar} days written</div>
      </div>
      <div className={`months${drawing ? " drawing" : ""}`}>
        {months.map((mo, mi) => (
          <div className="month" key={mo.label} style={{ ["--m" as string]: mi }}>
            <div className="month-label">{mo.label}</div>
            <div className="dots">
              {mo.days.map((day) => (
                <button
                  key={day.iso}
                  className="dotbtn"
                  disabled={day.future}
                  title={day.tip ? `${formatLong(day.iso)} · ${day.tip}` : undefined}
                  aria-label={`${formatLong(day.iso)}${day.tip ? `, ${day.tip.toLowerCase()}` : ""}`}
                  onClick={() => onOpen(day.iso)}
                >
                  <span className={`dot ${day.kind}`} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="legend">
        <span><span className="dot written" />Written</span>
        <span><span className="dot skipped" />Skipped</span>
        <span><span className="dot before" />Before you started</span>
        <span><span className="dot today keep-color" />Today</span>
        <span><span className="dot ahead" />Still ahead</span>
        <span>Click a dot to read that day</span>
      </div>
    </main>
  );
}

export function ReaderCard({
  date,
  entries,
  today,
  onDate,
  onEdit,
  onClose,
}: {
  date: string;
  entries: Record<string, string>;
  today: string;
  onDate: (date: string) => void;
  onEdit: (date: string) => void;
  onClose: () => void;
}) {
  const text = entries[date]?.trim() ? entries[date] : null;
  const written = Object.keys(entries).filter((d) => entries[d]?.trim()).sort();
  const prev = written.filter((d) => d < date).pop();
  const next = written.find((d) => d > date);

  return (
    <>
      <button className="backdrop" aria-label="Close entry" onClick={onClose} />
      <div className="card" role="dialog" aria-modal="true" aria-label={formatLong(date)}>
        <div className="cardhead">
          <h2 className="exp" style={{ margin: 0, fontSize: 13, fontWeight: 400, letterSpacing: "0.22em" }}>{formatLong(date)}</h2>
          <button className="iconbtn" style={{ marginRight: -12 }} aria-label="Close entry" onClick={onClose}><CloseIcon /></button>
        </div>
        <div className="journal" style={{ fontSize: 19, lineHeight: 1.7, whiteSpace: "pre-wrap", color: text ? undefined : "var(--muted)" }}>
          {text ?? (date === today ? "Today’s page is still open." : "No entry this day.")}
        </div>
        <div className="cardfoot">
          <button className="textlink" disabled={!prev} onClick={() => prev && onDate(prev)}>{prev ? `‹ ${formatShortSafe(prev)}` : "‹ Earlier"}</button>
          <button className="btn btn-sm" onClick={() => onEdit(date)}>{text ? "Open to edit" : "Write this day"}</button>
          <button className="textlink" disabled={!next} onClick={() => next && onDate(next)}>{next ? `${formatShortSafe(next)} ›` : "Later ›"}</button>
        </div>
      </div>
    </>
  );
}

function formatShortSafe(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS_SHORT[m - 1]} ${d}${y !== new Date().getFullYear() ? `, ${y}` : ""}`;
}
