import { describe, expect, it } from "vitest";
import { selectEntries } from "../lib/ask";

describe("choosing entries for a question", () => {
  const entries: Record<string, string> = {};
  for (let d = 1; d <= 28; d++) entries[`2026-02-${String(d).padStart(2, "0")}`] = `Ordinary day number ${d}. `.repeat(20);
  entries["2026-02-10"] += "Reading Seneca again, thinking about Stoicism and my drawing.";
  entries["2026-02-20"] += "So it goes, as Vonnegut said.";

  it("sends everything when it fits", () => {
    const r = selectEntries(entries, "Seneca and Vonnegut?");
    expect(r.partial).toBe(false);
    expect(r.selected).toHaveLength(28);
  });

  it("keeps the most relevant entries when over budget, in date order", () => {
    const r = selectEntries(entries, "connections between Seneca's stoic ideas and Vonnegut", 2000);
    expect(r.partial).toBe(true);
    const dates = r.selected.map((e) => e.date);
    expect(dates).toContain("2026-02-10");
    expect(dates).toContain("2026-02-20");
    expect([...dates].sort()).toEqual(dates);
    expect(r.selected.reduce((n, e) => n + e.text.length, 0)).toBeLessThanOrEqual(2000);
  });
});
