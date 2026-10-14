import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_WEEK as W } from "#evals/structuring/promise/calendar";

export const HELDOUT_INFORMAL: ReadonlyArray<PromiseCase> = [
  {
    id: "venue-headcount",
    source: "circleChat",
    category: "informal",
    day: W.mon,
    time: "10:30",
    lines: [
      { by: "anouk", text: "the venue needs our headcount by thursday" },
      {
        by: "brigid",
        text: "ima sort that out tmrw",
        promise: { to: ["anouk"], text: "Send the venue our headcount", due: W.tue },
      },
    ],
  },
  {
    id: "workshop-recording",
    source: "dm",
    category: "informal",
    day: W.wed,
    time: "15:50",
    lines: [
      { by: "cosimo", text: "can u share the workshop recording?" },
      {
        by: "delphine",
        text: "yep gonna upload it after this call",
        promise: { to: ["cosimo"], text: "Upload the workshop recording", softDue: W.wed },
      },
    ],
  },
  {
    id: "contract-tonight",
    source: "dm",
    category: "informal",
    day: W.tue,
    time: "15:20",
    lines: [
      { by: "ivo", text: "did u get a chance to look at the contract?" },
      {
        by: "kenji",
        text: "not yet, im def gonna read it tonight",
        promise: { to: ["ivo"], text: "Read the contract", due: W.tue },
      },
    ],
  },
  {
    id: "bus-stop-eta",
    source: "dm",
    category: "informal",
    day: W.thu,
    time: "08:40",
    lines: [
      { by: "emrys", text: "where are you?" },
      { by: "farid", text: "ill be there in 5" },
    ],
  },
  {
    id: "last-day-goodbye",
    source: "circleChat",
    category: "informal",
    day: W.fri,
    time: "17:00",
    lines: [
      { by: "greer", text: "last day today everyone!" },
      { by: "hallie", text: "im going to miss this team so much", decoy: true },
    ],
  },
  {
    id: "rooftop-after-work",
    source: "circleChat",
    category: "informal",
    day: W.wed,
    time: "13:10",
    lines: [
      { by: "lorcan", text: "the heatwave finally broke" },
      { by: "marisol", text: "imma stop by the rooftop bar after work", decoy: true },
    ],
  },
];
