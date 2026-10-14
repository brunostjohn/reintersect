import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_STORED_UNCHANGED: ReadonlyArray<PromiseCase> = [
  {
    id: "audit-prep-pack",
    source: "dm",
    category: "storedChange",
    day: W.tue,
    time: "15:00",
    stored: [
      {
        by: "theo",
        to: ["ada"],
        text: "Finish the audit prep pack",
        due: W.thu,
        saidDay: W.mon,
        saidTime: "12:00",
      },
    ],
    lines: [
      { by: "ada", text: "could you do the audit prep pack today instead?" },
      { by: "theo", text: "no can do, Thursday is the earliest", decoy: true },
    ],
  },
  {
    id: "capacity-numbers",
    source: "circleChat",
    category: "storedChange",
    day: W.tue,
    time: "16:00",
    stored: [
      {
        by: "kai",
        to: ["juno"],
        text: "Post the capacity numbers",
        due: W.wed,
        saidDay: W.mon,
        saidTime: "10:30",
      },
    ],
    lines: [
      { by: "juno", text: "are the capacity numbers still coming tomorrow?" },
      { by: "kai", text: "should be. they might slip a day, not sure yet", decoy: true },
    ],
  },
  {
    id: "migration-guide",
    source: "dm",
    category: "storedChange",
    day: W.wed,
    time: "14:00",
    present: ["kai"],
    stored: [
      {
        by: "mira",
        to: ["kai"],
        text: "Send Kai the migration guide",
        due: W.fri,
        saidDay: W.tue,
        saidTime: "09:30",
      },
    ],
    lines: [
      {
        by: "mira",
        text: "I actually enjoyed writing that migration guide. still coming Friday as planned",
        decoy: true,
      },
    ],
  },
  {
    id: "room-booking",
    source: "dm",
    category: "storedChange",
    day: W.wed,
    time: "09:00",
    stored: [
      {
        by: "juno",
        to: ["theo"],
        text: "Send Theo the supplier report",
        due: W.thu,
        saidDay: W.tue,
        saidTime: "10:00",
      },
    ],
    lines: [
      {
        by: "theo",
        text: "never mind about the room booking, I sorted it myself",
        decoy: true,
      },
      { by: "juno", text: "ok, thanks", decoy: true },
    ],
  },
  {
    id: "friday-deck-review",
    source: "circleChat",
    category: "storedChange",
    day: W.wed,
    time: "10:00",
    stored: [
      {
        by: "kai",
        to: ["ada"],
        text: "Send Ada the capacity report",
        due: W.fri,
        saidDay: W.mon,
        saidTime: "11:00",
      },
    ],
    lines: [
      { by: "ada", text: "is Mira's deck review still Friday?" },
      {
        by: "kai",
        text: "no, Mira can't make Friday, she says Monday instead",
        decoy: true,
      },
    ],
  },
  {
    id: "churn-chart-first",
    source: "call",
    category: "storedChange",
    day: W.tue,
    time: "15:20",
    stored: [
      {
        by: "ada",
        to: ["noor"],
        text: "Send Noor the funnel export",
        due: W.wed,
        saidDay: W.tue,
        saidTime: "15:02",
      },
    ],
    lines: [
      { by: "noor", text: "shall we start with the funnel" },
      {
        by: "ada",
        text: "actually can we look at the churn chart first instead",
        decoy: true,
      },
    ],
  },
  {
    id: "rollout-checklist",
    source: "circleChat",
    category: "storedChange",
    day: W.thu,
    time: "10:00",
    stored: [
      {
        by: "theo",
        to: ["juno"],
        text: "Send Juno the release checklist",
        due: W.fri,
        saidDay: W.tue,
        saidTime: "13:00",
      },
    ],
    lines: [
      { by: "juno", text: "still on for the release checklist tomorrow?" },
      { by: "theo", text: "yes, haven't forgotten, it's on my list", decoy: true },
    ],
  },
  {
    id: "board-deck",
    source: "dm",
    category: "storedChange",
    day: W.tue,
    time: "10:00",
    present: ["ada"],
    stored: [
      {
        by: "ada",
        to: ["kai"],
        text: "Send Kai the board deck",
        due: W.wed,
        saidDay: W.mon,
        saidTime: "13:00",
      },
    ],
    lines: [{ by: "kai", text: "no need to rush the board deck, Wednesday is still fine" }],
  },
  {
    id: "quarter-close-notes",
    source: "dm",
    category: "storedChange",
    day: W.wed,
    time: "10:00",
    present: ["mira"],
    stored: [
      {
        by: "mira",
        to: ["noor"],
        text: "Send Noor the quarter close notes",
        due: W.wed,
        saidDay: W.tue,
        saidTime: "16:00",
      },
    ],
    lines: [
      {
        by: "noor",
        text: "no need to send the notes this morning, any time today is fine",
        decoy: true,
      },
    ],
  },
  {
    id: "incident-summary",
    source: "circleChat",
    category: "storedChange",
    day: W.thu,
    time: "11:00",
    stored: [
      {
        by: "juno",
        to: ["noor"],
        text: "Write the incident summary",
        due: W.fri,
        saidDay: W.wed,
        saidTime: "10:00",
      },
    ],
    lines: [{ by: "theo", text: "honestly don't bother, nobody reads incident summaries" }],
  },
  {
    id: "offsite-agenda-copies",
    source: "circleChat",
    category: "storedChange",
    day: W.tue,
    time: "10:00",
    stored: [
      {
        by: "ada",
        to: ["mira", "juno"],
        text: "Send Mira and Juno the offsite agenda",
        due: W.wed,
        saidDay: W.mon,
        saidTime: "09:40",
      },
    ],
    lines: [
      {
        by: "juno",
        text: "no need to send me the agenda, I've got it from Mira's notes",
        decoy: true,
      },
    ],
  },
  {
    id: "board-report-appendix",
    source: "dm",
    category: "storedChange",
    day: W.wed,
    time: "10:00",
    present: ["theo"],
    stored: [
      {
        by: "theo",
        to: ["mira"],
        text: "Format the board report",
        due: W.thu,
        saidDay: W.tue,
        saidTime: "09:00",
      },
    ],
    lines: [{ by: "mira", text: "never mind the appendix, it's not going in", decoy: true }],
  },
  {
    id: "vendor-reply",
    source: "call",
    category: "storedChange",
    day: W.tue,
    time: "09:20",
    present: ["noor"],
    stored: [
      {
        by: "noor",
        to: ["kai"],
        text: "Reply to the vendor's questions",
        due: W.tue,
        saidDay: W.tue,
        saidTime: "09:05",
      },
    ],
    lines: [
      { by: "kai", text: "no need to reply to the vendor tonight, tomorrow morning is fine" },
    ],
  },
];
