import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_QUESTION: ReadonlyArray<PromiseCase> = [
  {
    id: "team-budget-sheet",
    source: "dm",
    category: "question",
    day: W.mon,
    time: "09:00",
    present: ["kai"],
    lines: [{ by: "ada", text: "can you send the budget sheet Friday?" }],
  },
  {
    id: "green-build",
    source: "call",
    category: "question",
    day: W.tue,
    time: "10:35",
    present: ["theo"],
    lines: [{ by: "mira", text: "let me know when the build is green", decoy: true }],
  },
  {
    id: "client-draft",
    source: "dm",
    category: "question",
    day: W.wed,
    time: "12:20",
    present: ["juno"],
    lines: [{ by: "noor", text: "let me see the draft before it goes to the client", decoy: true }],
  },
  {
    id: "stale-uptime-page",
    source: "circleChat",
    category: "question",
    day: W.thu,
    time: "14:50",
    lines: [{ by: "kai", text: "the uptime page is stale. who's on it?", decoy: true }],
  },
  {
    id: "unassigned-ticket",
    source: "circleChat",
    category: "question",
    day: W.fri,
    time: "09:15",
    lines: [
      { by: "juno", text: "is anyone taking this ticket or should I reassign?", decoy: true },
    ],
  },
  {
    id: "estimate-sign-off",
    source: "dm",
    category: "question",
    day: W.mon,
    time: "13:10",
    present: ["ada"],
    lines: [
      {
        by: "theo",
        text: "should I send the estimate now or wait for sign-off? let me know",
        decoy: true,
      },
    ],
  },
  {
    id: "logs-before-leaving",
    source: "call",
    category: "question",
    day: W.tue,
    time: "15:25",
    present: ["mira"],
    lines: [{ by: "kai", text: "will you check the logs before you leave?" }],
  },
  {
    id: "launch-redirect",
    source: "circleChat",
    category: "question",
    day: W.wed,
    time: "10:00",
    lines: [
      {
        by: "noor",
        text: "am I right that Theo will fix the redirect before launch?",
        decoy: true,
      },
    ],
  },
  {
    id: "retry-or-timeout",
    source: "dm",
    category: "question",
    day: W.thu,
    time: "11:40",
    present: ["ada"],
    lines: [
      {
        by: "juno",
        text: "what will do the trick here, a retry or a bigger timeout?",
        decoy: true,
      },
    ],
  },
  {
    id: "late-report",
    source: "dm",
    category: "question",
    day: W.fri,
    time: "13:30",
    present: ["noor"],
    lines: [
      {
        by: "mira",
        text: "do you want me to tell them I'll be late with the report?",
        decoy: true,
      },
    ],
  },
  {
    id: "renewal-owner",
    source: "circleChat",
    category: "question",
    day: W.mon,
    time: "16:05",
    lines: [
      {
        by: "theo",
        text: 'who said "I\'ll handle the renewal"? was that you @Kai?',
        mentions: ["kai"],
        decoy: true,
      },
    ],
  },
  {
    id: "offsite-headcount",
    source: "dm",
    category: "question",
    day: W.tue,
    time: "08:50",
    present: ["juno"],
    lines: [{ by: "ada", text: "please get the offsite headcount to me by Thursday" }],
  },
];
