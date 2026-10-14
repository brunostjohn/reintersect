import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_QUIET_CHANGE: ReadonlyArray<PromiseCase> = [
  {
    id: "vendor-shortlist",
    source: "dm",
    category: "quietChange",
    day: W.wed,
    time: "09:30",
    stored: [
      {
        by: "kai",
        to: ["ada"],
        text: "Send Ada the vendor shortlist",
        due: W.thu,
        saidDay: W.mon,
        saidTime: "10:00",
        change: { kind: "redate", on: 1, due: W.nextTue },
      },
    ],
    lines: [
      { by: "ada", text: "is Thursday still good for the vendor shortlist?" },
      { by: "kai", text: "Tuesday works better, two of the quotes land Monday night" },
    ],
  },
  {
    id: "budget-draft-review",
    source: "circleChat",
    category: "quietChange",
    day: W.thu,
    time: "15:00",
    stored: [
      {
        by: "juno",
        to: ["noor"],
        text: "Review Noor's budget draft",
        due: W.fri,
        saidDay: W.tue,
        saidTime: "11:00",
        change: { kind: "redate", on: 1, due: W.nextMon },
      },
    ],
    lines: [
      {
        by: "noor",
        text: "@Juno how's the budget draft review looking?",
        mentions: ["juno"],
      },
      { by: "juno", text: "Friday's looking tight on my side, Monday morning is safer" },
    ],
  },
  {
    id: "partner-demo-script",
    source: "call",
    category: "quietChange",
    day: W.tue,
    time: "14:20",
    stored: [
      {
        by: "theo",
        to: ["mira"],
        text: "Send Mira the partner demo script",
        due: W.wed,
        saidDay: W.tue,
        saidTime: "14:02",
        change: { kind: "redate", on: 1, due: W.thu },
      },
    ],
    lines: [
      { by: "mira", text: "are we still good for Wednesday with the demo script" },
      { by: "theo", text: "let's say Thursday, I'm in workshops all Wednesday" },
    ],
  },
  {
    id: "door-access-list",
    source: "circleChat",
    category: "quietChange",
    day: W.tue,
    time: "10:00",
    stored: [
      {
        by: "theo",
        to: ["juno"],
        text: "Send Juno the door access list",
        saidDay: W.mon,
        saidTime: "16:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      {
        by: "juno",
        text: "@Theo sorted, thanks. security gave me a copy this morning",
        mentions: ["theo"],
      },
    ],
  },
  {
    id: "spare-charger",
    source: "call",
    category: "quietChange",
    day: W.wed,
    time: "11:20",
    stored: [
      {
        by: "noor",
        to: ["mira"],
        text: "Bring Mira a spare laptop charger",
        due: W.thu,
        saidDay: W.wed,
        saidTime: "11:03",
        change: { kind: "close", on: 1 },
      },
    ],
    lines: [
      { by: "noor", text: "did you still want that charger" },
      { by: "mira", text: "found one in the drawer" },
    ],
  },
  {
    id: "deploy-walkthrough",
    source: "dm",
    category: "quietChange",
    day: W.thu,
    time: "13:00",
    stored: [
      {
        by: "theo",
        to: ["ada"],
        text: "Walk Ada through the deploy steps",
        due: W.fri,
        saidDay: W.wed,
        saidTime: "09:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [{ by: "ada", text: "all good on the deploy steps, Kai showed me this morning" }],
  },
  {
    id: "signed-contract-scan",
    source: "dm",
    category: "quietChange",
    day: W.tue,
    time: "11:00",
    stored: [
      {
        by: "ada",
        to: ["theo"],
        text: "Send Theo the signed contract scan",
        due: W.tue,
        saidDay: W.mon,
        saidTime: "15:00",
        change: { kind: "done", on: 0 },
      },
    ],
    lines: [{ by: "ada", text: "sent!" }],
  },
  {
    id: "launch-checklist",
    source: "circleChat",
    category: "quietChange",
    day: W.wed,
    time: "10:15",
    stored: [
      {
        by: "mira",
        to: ["kai"],
        text: "Share the launch checklist with Kai",
        due: W.wed,
        saidDay: W.tue,
        saidTime: "09:30",
        change: { kind: "done", on: 0 },
      },
    ],
    lines: [{ by: "mira", text: "@Kai it's in the shared folder now", mentions: ["kai"] }],
  },
  {
    id: "survey-invites",
    source: "call",
    category: "quietChange",
    day: W.thu,
    time: "10:25",
    stored: [
      {
        by: "juno",
        to: ["noor"],
        text: "Send out the survey invites",
        due: W.thu,
        saidDay: W.thu,
        saidTime: "10:02",
        change: { kind: "done", on: 1 },
      },
    ],
    lines: [
      { by: "noor", text: "where did we land on the survey invites" },
      { by: "juno", text: "they went out to everyone ten minutes ago" },
    ],
  },
  {
    id: "expense-receipts",
    source: "dm",
    category: "quietChange",
    day: W.thu,
    time: "16:00",
    stored: [
      {
        by: "kai",
        to: ["mira"],
        text: "Send Mira the expense receipts",
        due: W.fri,
        saidDay: W.wed,
        saidTime: "12:00",
        change: { kind: "done", on: 0 },
      },
    ],
    lines: [{ by: "mira", text: "receipts landed, thank you" }],
  },
];
