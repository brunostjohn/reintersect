import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_JOKE_IDIOM: ReadonlyArray<PromiseCase> = [
  {
    id: "dropped-staging-table",
    source: "circleChat",
    category: "jokeIdiom",
    day: W.mon,
    time: "10:10",
    lines: [
      { by: "kai", text: "who dropped the staging table?" },
      {
        by: "theo",
        text: "me. I promise I'll never touch prod on a Friday again",
        decoy: true,
      },
    ],
  },
  {
    id: "support-shift-cover",
    source: "dm",
    category: "jokeIdiom",
    day: W.tue,
    time: "11:00",
    lines: [
      { by: "ada", text: "covered your shift on the support queue" },
      { by: "mira", text: "you're a star, I owe you one" },
    ],
  },
  {
    id: "vendor-fix-eta",
    source: "call",
    category: "jokeIdiom",
    day: W.wed,
    time: "13:20",
    lines: [
      { by: "juno", text: "vendor says the fix lands this week" },
      { by: "noor", text: "I'll believe it when I see it", decoy: true },
    ],
  },
  {
    id: "demo-debrief",
    source: "call",
    category: "jokeIdiom",
    day: W.thu,
    time: "09:50",
    lines: [
      { by: "theo", text: "how did the demo go?" },
      { by: "kai", text: "I'll be honest, it was rough", decoy: true },
    ],
  },
  {
    id: "new-nav-opinion",
    source: "circleChat",
    category: "jokeIdiom",
    day: W.fri,
    time: "15:00",
    lines: [{ by: "mira", text: "I will say, the new nav is growing on me", decoy: true }],
  },
  {
    id: "planning-meeting",
    source: "dm",
    category: "jokeIdiom",
    day: W.mon,
    time: "16:30",
    present: ["ada"],
    lines: [{ by: "noor", text: "let me tell you, that planning meeting was a ride", decoy: true }],
  },
  {
    id: "migration-deadline",
    source: "circleChat",
    category: "jokeIdiom",
    day: W.tue,
    time: "14:10",
    lines: [
      {
        by: "kai",
        text: "if that migration finishes by Thursday I'll eat my hat",
        decoy: true,
      },
    ],
  },
  {
    id: "push-to-main",
    source: "dm",
    category: "jokeIdiom",
    day: W.wed,
    time: "10:40",
    lines: [
      { by: "juno", text: "pushed straight to main, oops" },
      { by: "theo", text: "I'm going to pretend I didn't see that", decoy: true },
    ],
  },
  {
    id: "flaky-test-streak",
    source: "circleChat",
    category: "jokeIdiom",
    day: W.thu,
    time: "12:15",
    lines: [
      {
        by: "ada",
        text: "well I'll be damned, the flaky test passed five times in a row",
        decoy: true,
      },
    ],
  },
  {
    id: "offline-mode-monday",
    source: "dm",
    category: "jokeIdiom",
    day: W.fri,
    time: "09:40",
    lines: [
      { by: "mira", text: "can we support offline mode by Monday?" },
      {
        by: "noor",
        text: "sure, I'll just rewrite the whole sync engine over the weekend, no problem",
        decoy: true,
      },
    ],
  },
  {
    id: "certificate-auto-renewal",
    source: "circleChat",
    category: "jokeIdiom",
    day: W.mon,
    time: "13:50",
    lines: [
      { by: "theo", text: "will the certificate renewal go through on its own?" },
      { by: "juno", text: "wouldn't bet on it", decoy: true },
    ],
  },
  {
    id: "bigger-office",
    source: "call",
    category: "jokeIdiom",
    day: W.tue,
    time: "16:45",
    lines: [
      { by: "kai", text: "so do we take the bigger office?" },
      { by: "ada", text: "let's sleep on it", decoy: true },
    ],
  },
  {
    id: "vendor-backlog",
    source: "circleChat",
    category: "jokeIdiom",
    day: W.wed,
    time: "15:35",
    lines: [
      {
        by: "noor",
        text: 'I\'ll take "things the vendor will never fix" for 500',
        decoy: true,
      },
    ],
  },
];
