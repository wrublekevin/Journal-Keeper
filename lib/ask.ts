// Chooses which entries to send with a question.
// Small journals: everything. Large ones: the entries that share the most
// words with the question, topped up with recent entries, within a budget.

export const ASK_BUDGET_CHARS = 550_000;

const STOP = new Set(
  "the a an and or but if then so of to in on at for with about from into over between is are was were be been am i me my mine you your we our it its this that these those there here what which who whom how when where why do does did have has had not no yes see any some all past journal journals entries entry connections connection".split(" "),
);

function terms(question: string): string[] {
  return [...new Set(question.toLowerCase().match(/[a-z0-9']{3,}/g) ?? [])]
    .map((t) => t.replace(/'s$/, ""))
    .filter((t) => !STOP.has(t));
}

export function selectEntries(
  entries: Record<string, string>,
  question: string,
  budget = ASK_BUDGET_CHARS,
): { selected: { date: string; text: string }[]; partial: boolean; total: number } {
  const all = Object.keys(entries)
    .filter((d) => entries[d]?.trim())
    .sort()
    .map((date) => ({ date, text: entries[date] }));
  const size = all.reduce((n, e) => n + e.text.length, 0);
  if (size <= budget) return { selected: all, partial: false, total: all.length };

  const qs = terms(question);
  const scored = all.map((e, i) => {
    const lower = e.text.toLowerCase();
    let score = 0;
    for (const t of qs) {
      const stem = t.length > 5 ? t.slice(0, t.length - 2) : t; // stoic/stoicism, vonnegut's
      score += (lower.split(stem).length - 1) * 3;
    }
    return { e, score, recency: i / all.length };
  });
  scored.sort((a, b) => b.score - a.score || b.recency - a.recency);

  const picked: typeof all = [];
  let used = 0;
  for (const s of scored) {
    if (used + s.e.text.length > budget) continue;
    picked.push(s.e);
    used += s.e.text.length;
  }
  picked.sort((a, b) => (a.date < b.date ? -1 : 1));
  return { selected: picked, partial: true, total: all.length };
}
