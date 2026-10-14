import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_WEEK as H } from "#evals/structuring/promise/calendar";

export const HELDOUT_QUIET_CHANGE: ReadonlyArray<PromiseCase> = [
  {
    id: "planting-plan",
    source: "dm",
    category: "quietChange",
    day: H.tue,
    time: "15:00",
    stored: [
      {
        by: "oskar",
        to: ["pilar"],
        text: "Send Pilar the planting plan",
        due: H.wed,
        saidDay: H.mon,
        saidTime: "09:30",
        change: { kind: "redate", on: 1, due: H.thu },
      },
    ],
    lines: [
      { by: "pilar", text: "is the planting plan coming Wednesday?" },
      {
        by: "oskar",
        text: "Thursday suits me better, the soil results arrive Wednesday night",
      },
    ],
  },
  {
    id: "song-sheets",
    source: "circleChat",
    category: "quietChange",
    day: H.wed,
    time: "09:00",
    stored: [
      {
        by: "hallie",
        to: ["ivo"],
        text: "Print the song sheets for Ivo",
        due: H.thu,
        saidDay: H.tue,
        saidTime: "10:00",
        change: { kind: "close", on: 0 },
      },
    ],
    lines: [
      {
        by: "ivo",
        text: "@Hallie the song sheets are taken care of, thank you, the library printed a set",
        mentions: ["hallie"],
      },
    ],
  },
  {
    id: "tent-pegs",
    source: "call",
    category: "quietChange",
    day: H.fri,
    time: "10:20",
    stored: [
      {
        by: "farid",
        to: ["greer"],
        text: "Bring Greer a bag of tent pegs",
        saidDay: H.fri,
        saidTime: "10:03",
        change: { kind: "close", on: 1 },
      },
    ],
    lines: [
      { by: "farid", text: "do you still want those tent pegs" },
      { by: "greer", text: "turns out there was a full bag in the van" },
    ],
  },
  {
    id: "hire-invoice",
    source: "dm",
    category: "quietChange",
    day: H.thu,
    time: "11:30",
    stored: [
      {
        by: "lorcan",
        to: ["marisol"],
        text: "Email Marisol the hire invoice",
        due: H.thu,
        saidDay: H.wed,
        saidTime: "14:00",
        change: { kind: "done", on: 0 },
      },
    ],
    lines: [{ by: "lorcan", text: "that's with you now" }],
  },
  {
    id: "rehearsal-room-key",
    source: "circleChat",
    category: "quietChange",
    day: H.fri,
    time: "08:40",
    stored: [
      {
        by: "uma",
        to: ["zeno"],
        text: "Leave the rehearsal room key for Zeno",
        due: H.fri,
        saidDay: H.thu,
        saidTime: "09:00",
        change: { kind: "done", on: 0 },
      },
    ],
    lines: [
      {
        by: "zeno",
        text: "@Uma picked it up from the front desk, cheers",
        mentions: ["uma"],
      },
    ],
  },
];
