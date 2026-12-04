// Original prompts: direct and introspective, for someone using the journal
// to understand themselves better. Prompts may look forward; summaries never do.

export const PROMPTS: string[] = [
  "What took up the most room in your head today?",
  "Where did you hold back today, and why?",
  "What did you handle better than you would have a year ago?",
  "Who did you think about today but didn't talk to?",
  "What drained you today? What gave some of it back?",
  "What are you avoiding writing about?",
  "What happened today that you'd want to remember in ten years?",
  "What did you say yes to today that you meant as no?",
  "When did you feel most like yourself today?",
  "What's one thing you're carrying that isn't yours to carry?",
  "What did you get wrong today, and what does it tell you?",
  "Who made today easier? Did they know it?",
  "What are you pretending not to know?",
  "What's the conversation you keep rehearsing in your head?",
  "What did your body tell you today that you ignored?",
  "Where did your time actually go today?",
  "What would you do differently if no one were watching?",
  "What are you proud of that nobody noticed?",
  "What made you angry today? What was underneath it?",
  "What's something you want but haven't admitted out loud?",
  "What did you learn about someone close to you this week?",
  "What's a small thing that went right today?",
  "What are you waiting for permission to do?",
  "What habit served you today? Which one cost you?",
  "What are you looking forward to, honestly?",
  "What would you tell yourself from this morning?",
  "Where did you choose comfort over growth today?",
  "What did you notice today that you usually miss?",
  "What's been on repeat in your head this week?",
  "What do you need more of right now? Less of?",
  "What did you do today because it was right, not easy?",
  "Who do you owe a call, an apology or a thank-you?",
  "What fear made a decision for you today?",
  "What's changed in you over the last month?",
  "What are you still figuring out?",
];

/** The same prompt all night, a different one each day. */
export function promptForDate(date: string): number {
  let h = 0;
  for (const c of date) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % PROMPTS.length;
}

export function nextPrompt(current: number): number {
  if (PROMPTS.length < 2) return 0;
  let n = current;
  while (n === current) n = Math.floor(Math.random() * PROMPTS.length);
  return n;
}
