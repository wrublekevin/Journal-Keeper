import { describe, expect, it } from "vitest";
import { addYears, entryDateFor, formatLong, periodRange } from "../lib/dates";

describe("entry day cutoff", () => {
  it("counts writing before 4 AM toward the previous night", () => {
    expect(entryDateFor(new Date(2026, 10, 30, 0, 40), 4)).toBe("2026-11-29");
    expect(entryDateFor(new Date(2026, 10, 30, 3, 59), 4)).toBe("2026-11-29");
    expect(entryDateFor(new Date(2026, 10, 30, 4, 0), 4)).toBe("2026-11-30");
    expect(entryDateFor(new Date(2026, 11, 1, 1, 0), 4)).toBe("2026-11-30");
    expect(entryDateFor(new Date(2026, 10, 30, 0, 40), 0)).toBe("2026-11-30");
  });
});

describe("formatting", () => {
  it("writes the long date", () => {
    expect(formatLong("2026-11-30")).toBe("Monday, November 30, 2026");
  });
  it("handles leap days a year back", () => {
    expect(addYears("2028-02-29", -1)).toBe("2027-02-28");
  });
});

describe("theme periods", () => {
  const today = "2026-11-30";
  it("last two weeks is 14 days ending today", () => {
    expect(periodRange("two", today, 0)).toMatchObject({ start: "2026-11-17", end: today });
  });
  it("months, quarters and years step back on the calendar", () => {
    expect(periodRange("month", today, -1)).toMatchObject({ start: "2026-10-01", end: "2026-10-31", label: "October 2026" });
    expect(periodRange("month", today, -11)).toMatchObject({ start: "2025-12-01", label: "December 2025" });
    expect(periodRange("quarter", today, 0)).toMatchObject({ start: "2026-10-01", end: today });
    expect(periodRange("quarter", today, -4)).toMatchObject({ start: "2025-10-01", end: "2025-12-31" });
    expect(periodRange("year", today, 0).label).toBe("2026 · So far");
    expect(periodRange("year", today, -1)).toMatchObject({ start: "2025-01-01", end: "2025-12-31", label: "2025" });
  });
});
