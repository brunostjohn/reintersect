import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_WEEK as H } from "#evals/structuring/promise/calendar";

export const HELDOUT_TALK: ReadonlyArray<PromiseCase> = [
  {
    id: "filing-cabinet",
    source: "circleChat",
    category: "intention",
    day: H.mon,
    time: "10:40",
    lines: [{ by: "zeno", text: "I really ought to sort out that filing cabinet" }],
  },
  {
    id: "basement-signage",
    source: "dm",
    category: "intention",
    day: H.tue,
    time: "16:10",
    lines: [
      { by: "anouk", text: "the old signage is still in the basement" },
      { by: "brigid", text: "one of these days I'll take it all to the tip", decoy: true },
    ],
  },
  {
    id: "second-coffee",
    source: "circleChat",
    category: "intention",
    day: H.wed,
    time: "08:50",
    lines: [
      {
        by: "cosimo",
        text: "I'm going to need a second coffee before this meeting",
        decoy: true,
      },
    ],
  },
  {
    id: "friday-absence",
    source: "dm",
    category: "intention",
    day: H.thu,
    time: "12:00",
    present: ["emrys"],
    lines: [{ by: "delphine", text: "just so you know, I'll be away on Friday", decoy: true }],
  },
  {
    id: "espresso-machine",
    source: "circleChat",
    category: "intention",
    day: H.fri,
    time: "15:20",
    lines: [
      {
        by: "farid",
        text: "if we ever win the lottery I'll buy us a proper espresso machine",
        decoy: true,
      },
    ],
  },
  {
    id: "first-aid-log",
    source: "dm",
    category: "intention",
    day: H.mon,
    time: "14:05",
    lines: [
      { by: "greer", text: "nobody has updated the first aid log in months" },
      {
        by: "hallie",
        text: "I keep meaning to. I always think I'll do it on a quiet day and there never is one",
        decoy: true,
      },
    ],
  },
  {
    id: "lab-samples",
    source: "call",
    category: "pastStatus",
    day: H.tue,
    time: "09:10",
    lines: [
      { by: "ivo", text: "did the samples go to the lab?" },
      { by: "kenji", text: "posted them yesterday, tracking says they arrive today" },
    ],
  },
  {
    id: "name-badges",
    source: "dm",
    category: "pastStatus",
    day: H.wed,
    time: "10:55",
    lines: [
      { by: "lorcan", text: "you mentioned ordering name badges?" },
      {
        by: "marisol",
        text: "I said I'll order them and I have, they arrive Thursday",
        decoy: true,
      },
    ],
  },
  {
    id: "kitchen-leak",
    source: "circleChat",
    category: "pastStatus",
    day: H.thu,
    time: "11:35",
    lines: [
      { by: "niamh", text: "is the leak in the kitchen dealt with?" },
      { by: "oskar", text: "I was on it first thing, plumber's been and gone", decoy: true },
    ],
  },
  {
    id: "deposit-refund",
    source: "call",
    category: "pastStatus",
    day: H.fri,
    time: "13:05",
    lines: [
      { by: "pilar", text: "has the deposit been refunded?" },
      { by: "saoirse", text: "let me look. yes, it cleared on Wednesday", decoy: true },
    ],
  },
  {
    id: "stock-take",
    source: "circleChat",
    category: "pastStatus",
    day: H.mon,
    time: "16:00",
    lines: [{ by: "tariq", text: "stock take is finished, everything is counted and logged" }],
  },
  {
    id: "marquee-setup",
    source: "circleChat",
    category: "pastStatus",
    day: H.tue,
    time: "14:40",
    lines: [
      {
        by: "uma",
        text: "the marquee is up. I'll admit I didn't think we'd manage it in the wind",
        decoy: true,
      },
    ],
  },
];
