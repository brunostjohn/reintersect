import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_STORED_CHANGE: ReadonlyArray<PromiseCase> = [
  {
    id: "vendor-comparison",
    source: "dm",
    category: "storedChange",
    day: W.thu,
    time: "09:30",
    stored: [
      {
        by: "kai",
        to: ["ada"],
        text: "Send Ada the vendor comparison",
        due: W.fri,
        saidDay: W.mon,
        saidTime: "10:00",
        change: { kind: "redate", on: 1, due: W.nextMon },
      },
    ],
    lines: [
      { by: "ada", text: "is the vendor comparison still on for tomorrow?" },
      { by: "kai", text: "it's slipping, sorry. I'll have it to you Monday instead" },
    ],
  },
  {
    id: "hiring-plan-review",
    source: "dm",
    category: "storedChange",
    day: W.wed,
    time: "15:00",
    present: ["theo"],
    stored: [
      {
        by: "mira",
        to: ["theo"],
        text: "Review Theo's hiring plan",
        due: W.thu,
        saidDay: W.tue,
        saidTime: "11:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      {
        by: "mira",
        text: "bad news, I can't get to your hiring plan after all, I'm off sick from tomorrow",
      },
    ],
  },
  {
    id: "status-page-update",
    source: "circleChat",
    category: "storedChange",
    day: W.tue,
    time: "10:00",
    stored: [
      {
        by: "juno",
        to: ["noor"],
        text: "Publish the status page update",
        due: W.wed,
        saidDay: W.mon,
        saidTime: "14:00",
        change: { kind: "redate", on: 1, due: W.tue },
      },
    ],
    lines: [
      { by: "noor", text: "any chance the status page update could go out today?" },
      { by: "juno", text: "ok, I'll push it out today instead" },
    ],
  },
  {
    id: "onboarding-guide",
    source: "circleChat",
    category: "storedChange",
    day: W.wed,
    time: "11:00",
    stored: [
      {
        by: "ada",
        to: ["theo"],
        text: "Write the onboarding guide for both apps",
        due: W.fri,
        saidDay: W.mon,
        saidTime: "09:00",
        change: { kind: "reword", on: 1 },
      },
    ],
    lines: [
      { by: "theo", text: "how's the onboarding guide coming along?" },
      { by: "ada", text: "change of plan: I'll cover the web app only, still by Friday" },
    ],
  },
  {
    id: "importer-demo",
    source: "call",
    category: "storedChange",
    day: W.tue,
    time: "14:20",
    stored: [
      {
        by: "theo",
        to: ["kai"],
        text: "Run the importer demo",
        due: W.thu,
        saidDay: W.tue,
        saidTime: "14:05",
        change: { kind: "close", on: 1 },
      },
    ],
    lines: [
      { by: "kai", text: "so we're set for the importer demo on Thursday" },
      {
        by: "theo",
        text: "actually, scratch that, I can't run the demo, I'm on leave Thursday",
      },
    ],
  },
  {
    id: "audit-checklist",
    source: "call",
    category: "storedChange",
    day: W.mon,
    time: "11:20",
    stored: [
      {
        by: "noor",
        to: ["mira"],
        text: "Send Mira the audit checklist",
        due: W.wed,
        saidDay: W.mon,
        saidTime: "11:02",
        change: { kind: "redate", on: 1, due: W.fri },
      },
    ],
    lines: [
      { by: "mira", text: "the audit moved to next week by the way" },
      { by: "noor", text: "oh good, then I'll move the checklist to Friday instead" },
    ],
  },
  {
    id: "bank-wire-call",
    source: "dm",
    category: "storedChange",
    day: W.tue,
    time: "13:40",
    present: ["kai"],
    stored: [
      {
        by: "ada",
        to: ["kai"],
        text: "Call the bank about the wire",
        due: W.tue,
        time: "14:00",
        saidDay: W.tue,
        saidTime: "09:00",
        change: { kind: "redate", on: 0, due: W.tue, time: "16:00" },
      },
    ],
    lines: [{ by: "ada", text: "running late here, I'll call the bank at 4 instead" }],
  },
  {
    id: "api-keys-list",
    source: "dm",
    category: "storedChange",
    day: W.thu,
    time: "13:00",
    stored: [
      {
        by: "theo",
        to: ["juno"],
        text: "Send Juno the old API keys list",
        saidDay: W.wed,
        saidTime: "10:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      { by: "juno", text: "no need for the keys list any more, found it in the vault" },
      { by: "theo", text: "ok, great" },
    ],
  },
  {
    id: "archive-brochure",
    source: "dm",
    category: "storedChange",
    day: W.wed,
    time: "09:30",
    present: ["noor"],
    stored: [
      {
        by: "noor",
        to: ["mira"],
        text: "Send Mira the 2025 brochure",
        due: W.thu,
        saidDay: W.tue,
        saidTime: "15:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      {
        by: "mira",
        text: "no need for the 2025 brochure any more, I found a copy in the archive",
      },
    ],
  },
  {
    id: "pricing-faq-page",
    source: "circleChat",
    category: "storedChange",
    day: W.tue,
    time: "11:00",
    stored: [
      {
        by: "kai",
        to: ["ada"],
        text: "Update the pricing FAQ",
        due: W.thu,
        saidDay: W.mon,
        saidTime: "16:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      {
        by: "ada",
        text: "@Kai don't bother with the FAQ update, we're retiring that page",
        mentions: ["kai"],
      },
    ],
  },
  {
    id: "staging-credentials",
    source: "call",
    category: "storedChange",
    day: W.fri,
    time: "10:20",
    stored: [
      {
        by: "theo",
        to: ["juno"],
        text: "Send Juno the staging credentials",
        saidDay: W.fri,
        saidTime: "10:03",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      { by: "juno", text: "oh, never mind about the staging credentials, Noor gave me access" },
      { by: "theo", text: "great" },
    ],
  },
];
