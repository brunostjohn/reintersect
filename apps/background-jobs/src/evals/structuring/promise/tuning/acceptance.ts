import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_ACCEPTANCE: ReadonlyArray<PromiseCase> = [
  {
    id: "budget-sheet-friday",
    source: "dm",
    category: "acceptance",
    day: W.mon,
    time: "09:30",
    lines: [
      { by: "ada", text: "can you send the budget sheet Friday?" },
      {
        by: "kai",
        text: "yep",
        promise: { to: ["ada"], text: "Send Ada the budget sheet", due: W.fri },
      },
    ],
  },
  {
    id: "auth-pr-review",
    source: "dm",
    category: "acceptance",
    day: W.tue,
    time: "10:20",
    lines: [
      { by: "mira", text: "can you review the auth PR before standup tomorrow?" },
      {
        by: "theo",
        text: "will do",
        promise: { to: ["mira"], text: "Review the auth PR", due: W.wed },
      },
    ],
  },
  {
    id: "spike-error-logs",
    source: "circleChat",
    category: "acceptance",
    day: W.wed,
    time: "11:00",
    lines: [
      {
        by: "juno",
        text: "@Noor can you pull the error logs for the 9am spike?",
        mentions: ["noor"],
      },
      {
        by: "noor",
        text: "on it",
        promise: { to: ["juno"], text: "Pull the error logs for the 9am spike" },
      },
    ],
  },
  {
    id: "corrected-invoice",
    source: "call",
    category: "acceptance",
    day: W.thu,
    time: "09:45",
    lines: [
      { by: "kai", text: "I need the corrected invoice by Monday, can you do that?" },
      {
        by: "ada",
        text: "sure, I'll have it to you by then",
        promise: { to: ["kai"], text: "Send Kai the corrected invoice", due: W.nextMon },
      },
    ],
  },
  {
    id: "on-call-rota-update",
    source: "dm",
    category: "acceptance",
    day: W.fri,
    time: "10:10",
    lines: [
      { by: "noor", text: "can you update the on-call rota today?" },
      {
        by: "mira",
        text: "👍",
        promise: { to: ["noor"], text: "Update the on-call rota", due: W.fri },
      },
    ],
  },
  {
    id: "banner-printer",
    source: "call",
    category: "acceptance",
    day: W.mon,
    time: "14:00",
    lines: [
      { by: "theo", text: "could you chase the printer about the banners?" },
      {
        by: "juno",
        text: "yes, leave it with me",
        promise: { to: ["theo"], text: "Chase the printer about the banners" },
      },
    ],
  },
  {
    id: "customer-workshop",
    source: "call",
    category: "acceptance",
    day: W.tue,
    time: "13:15",
    lines: [
      { by: "ada", text: "can you take the customer workshop on Thursday?" },
      { by: "noor", text: "can't this week, sorry, I'm at the conference" },
    ],
  },
  {
    id: "sales-numbers",
    source: "circleChat",
    category: "acceptance",
    day: W.wed,
    time: "14:30",
    lines: [
      {
        by: "mira",
        text: "@Kai can you send the sales numbers by Friday?",
        mentions: ["kai"],
      },
      {
        by: "theo",
        text: "Kai's out this week, I'll send them",
        promise: {
          to: ["mira"],
          maybeTo: ["kai"],
          text: "Send Mira the sales numbers",
          due: W.fri,
        },
      },
    ],
  },
  {
    id: "qa-test-plan",
    source: "dm",
    category: "acceptance",
    day: W.thu,
    time: "15:20",
    lines: [
      { by: "juno", text: "can you get the test plan to QA?" },
      {
        by: "kai",
        text: "yes, I will send it over first thing Monday",
        promise: { to: ["juno"], text: "Send the test plan to QA", due: W.nextMon },
      },
    ],
  },
  {
    id: "board-pack-deadline",
    source: "dm",
    category: "acceptance",
    day: W.fri,
    time: "11:30",
    lines: [
      { by: "mira", text: "the board pack needs to be final by the 21st" },
      { by: "ada", text: "ok" },
    ],
  },
  {
    id: "meeting-room-invite",
    source: "dm",
    category: "acceptance",
    day: W.mon,
    time: "11:15",
    lines: [
      { by: "noor", text: "can you book the meeting room and send the invite?" },
      {
        by: "theo",
        text: "will do, room first, invite right after",
        promise: { to: ["noor"], text: "Book the meeting room and send the invite" },
      },
    ],
  },
  {
    id: "incident-write-up",
    source: "circleChat",
    category: "acceptance",
    day: W.tue,
    time: "16:10",
    lines: [
      { by: "ada", text: "can someone own the incident write-up?" },
      { by: "juno", text: "what's the deadline?" },
      { by: "ada", text: "Thursday" },
      {
        by: "juno",
        text: "fine, I've got this",
        promise: { to: ["ada"], text: "Write up the incident", due: W.thu },
      },
    ],
  },
  {
    id: "retention-query",
    source: "dm",
    category: "acceptance",
    day: W.wed,
    time: "09:05",
    lines: [
      { by: "kai", text: "can you send me the retention query?" },
      { by: "mira", text: "which one, the weekly cohort or the monthly?" },
    ],
  },
];
