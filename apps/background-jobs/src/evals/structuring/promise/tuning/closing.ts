import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_CLOSING: ReadonlyArray<PromiseCase> = [
  {
    id: "pricing-tiers-page",
    source: "circleChat",
    category: "release",
    day: W.tue,
    time: "10:00",
    lines: [
      {
        by: "theo",
        text: "@Kai can you update the pricing page with the new tiers?",
        mentions: ["kai"],
      },
      { by: "kai", text: "I'll update it this afternoon", closedOn: 2 },
      { by: "theo", text: "never mind, I just did it myself" },
    ],
  },
  {
    id: "intro-paragraph-tone",
    source: "dm",
    category: "release",
    day: W.wed,
    time: "16:00",
    lines: [
      { by: "ada", text: "the intro paragraph reads a bit stiff" },
      { by: "juno", text: "I'll rework it tonight", closedOn: 2 },
      { by: "ada", text: "actually, leave it, it's fine as it is" },
    ],
  },
  {
    id: "q3-import-rerun",
    source: "call",
    category: "release",
    day: W.thu,
    time: "11:00",
    lines: [
      { by: "mira", text: "someone needs to rerun the import for the Q3 sheet" },
      { by: "noor", text: "I'll rerun it after this call", closedOn: 2 },
      { by: "mira", text: "oh nvm, Kai already reran it this morning" },
    ],
  },
  {
    id: "safari-avatar-upload",
    source: "circleChat",
    category: "release",
    day: W.mon,
    time: "11:30",
    lines: [
      { by: "kai", text: "avatar uploads fail on Safari" },
      {
        by: "theo",
        text: "will fix! @Reintersect find out why avatar uploads fail on Safari and open a PR with the fix",
        mentions: ["reintersect"],
        decoy: true,
      },
    ],
  },
  {
    id: "csv-last-column",
    source: "circleChat",
    category: "release",
    day: W.wed,
    time: "14:30",
    lines: [
      { by: "mira", text: "the CSV export drops the last column" },
      { by: "juno", text: "I'll fix it tomorrow", closedOn: 2 },
      {
        by: "juno",
        text: "actually, I'll let @Reintersect take this one",
        mentions: ["reintersect"],
      },
    ],
  },
  {
    id: "offsite-venue-booking",
    source: "dm",
    category: "storedChange",
    day: W.wed,
    time: "09:30",
    stored: [
      {
        by: "theo",
        to: ["ada"],
        text: "Book the venue for the offsite",
        due: W.fri,
        saidDay: W.mon,
        saidTime: "11:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [{ by: "ada", text: "nvm the venue, I booked it myself" }],
  },
  {
    id: "crm-duplicates",
    source: "circleChat",
    category: "storedChange",
    day: W.thu,
    time: "10:00",
    stored: [
      {
        by: "noor",
        to: ["kai"],
        text: "Merge the duplicate customer records in the CRM",
        saidDay: W.tue,
        saidTime: "15:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      {
        by: "noor",
        text: "@Reintersect merge the duplicate customer records in the CRM for me, I won't get to it this week",
        mentions: ["reintersect"],
      },
    ],
  },
  {
    id: "gallery-previews",
    source: "dm",
    category: "storedChange",
    day: W.tue,
    time: "21:00",
    stored: [
      {
        by: "kai",
        to: ["mira"],
        text: "Fix the broken image previews in the gallery",
        saidDay: W.mon,
        saidTime: "10:00",
      },
    ],
    lines: [
      { by: "mira", text: "the calendar sync double-booked me again" },
      { by: "kai", text: "ugh, this thing is cursed. I'll burn it all down one day", decoy: true },
    ],
  },
  {
    id: "board-chart-colours",
    source: "circleChat",
    category: "storedChange",
    day: W.fri,
    time: "11:00",
    stored: [
      {
        by: "ada",
        to: ["juno"],
        text: "Redo the chart colours in the board deck",
        due: W.fri,
        saidDay: W.wed,
        saidTime: "16:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [{ by: "juno", text: "leave it as it is, the board liked the chart colours" }],
  },
];
