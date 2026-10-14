import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_INTENTION: ReadonlyArray<PromiseCase> = [
  {
    id: "migrations-folder",
    source: "circleChat",
    category: "intention",
    day: W.mon,
    time: "11:05",
    lines: [{ by: "kai", text: "I should really clean up that migrations folder" }],
  },
  {
    id: "old-webhooks-endpoint",
    source: "call",
    category: "intention",
    day: W.tue,
    time: "13:40",
    lines: [
      { by: "mira", text: "the old webhooks endpoint is still up" },
      { by: "juno", text: "yeah, I'll probably get rid of it at some point", decoy: true },
    ],
  },
  {
    id: "dashboard-monitor",
    source: "circleChat",
    category: "intention",
    day: W.wed,
    time: "10:20",
    lines: [
      { by: "theo", text: "I'm going to need a bigger monitor for these dashboards", decoy: true },
    ],
  },
  {
    id: "learning-rust",
    source: "circleChat",
    category: "intention",
    day: W.thu,
    time: "15:10",
    lines: [{ by: "ada", text: "one day I'll learn Rust properly", decoy: true }],
  },
  {
    id: "offline-morning",
    source: "dm",
    category: "intention",
    day: W.fri,
    time: "16:00",
    present: ["kai"],
    lines: [{ by: "noor", text: "heads up, I'll be offline tomorrow morning", decoy: true }],
  },
  {
    id: "lunch-break",
    source: "circleChat",
    category: "intention",
    day: W.mon,
    time: "12:30",
    lines: [{ by: "juno", text: "I'm going to grab lunch, back in 30", decoy: true }],
  },
  {
    id: "reporting-module",
    source: "call",
    category: "intention",
    day: W.tue,
    time: "10:50",
    lines: [
      { by: "theo", text: "that reporting module is a mess" },
      { by: "mira", text: "if I had the time I'd rewrite the whole thing" },
    ],
  },
  {
    id: "billing-code",
    source: "circleChat",
    category: "intention",
    day: W.wed,
    time: "14:45",
    lines: [{ by: "kai", text: "I'll never understand how this billing code works", decoy: true }],
  },
  {
    id: "friday-merges",
    source: "circleChat",
    category: "intention",
    day: W.thu,
    time: "09:30",
    lines: [{ by: "noor", text: "note to self: I will stop merging on Fridays", decoy: true }],
  },
  {
    id: "deploy-flow-docs",
    source: "dm",
    category: "intention",
    day: W.fri,
    time: "11:20",
    lines: [
      { by: "ada", text: "I wish someone would finally document the deploy flow" },
      {
        by: "juno",
        text: "same. I keep thinking I'll write it up, then the week disappears",
        decoy: true,
      },
    ],
  },
  {
    id: "events-table-split",
    source: "dm",
    category: "intention",
    day: W.mon,
    time: "14:15",
    present: ["theo"],
    lines: [
      {
        by: "kai",
        text: "thinking out loud: I'll need to split that events table eventually, but not this quarter",
        decoy: true,
      },
    ],
  },
  {
    id: "vendor-switch",
    source: "circleChat",
    category: "intention",
    day: W.tue,
    time: "16:30",
    lines: [
      {
        by: "mira",
        text: "honestly I'd move us off that vendor tomorrow if it were up to me",
      },
    ],
  },
];
