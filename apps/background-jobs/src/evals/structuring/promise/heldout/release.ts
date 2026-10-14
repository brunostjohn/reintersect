import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_WEEK as H } from "#evals/structuring/promise/calendar";

export const HELDOUT_RELEASE: ReadonlyArray<PromiseCase> = [
  {
    id: "newsletter-copies",
    source: "dm",
    category: "release",
    day: H.mon,
    time: "10:00",
    lines: [
      { by: "anouk", text: "could you print fifty copies of the newsletter?" },
      { by: "cosimo", text: "I'll run them off this afternoon", closedOn: 2 },
      { by: "anouk", text: "no need now, the office did them this morning" },
    ],
  },
  {
    id: "gazebo-loan",
    source: "circleChat",
    category: "release",
    day: H.tue,
    time: "13:00",
    lines: [
      {
        by: "emrys",
        text: "@Farid can we borrow your gazebo for Saturday?",
        mentions: ["farid"],
      },
      { by: "farid", text: "yes, I'll drop it round on Friday", closedOn: 2 },
      { by: "emrys", text: "don't bother, the school is lending us theirs" },
    ],
  },
  {
    id: "rota-printout",
    source: "call",
    category: "release",
    day: H.wed,
    time: "10:00",
    lines: [
      { by: "greer", text: "can you bring a printout of the rota tomorrow" },
      { by: "hallie", text: "sure, I'll print one tonight", closedOn: 2 },
      { by: "greer", text: "actually never mind, I can use my phone" },
    ],
  },
  {
    id: "evening-float-count",
    source: "dm",
    category: "release",
    day: H.thu,
    time: "15:30",
    lines: [
      {
        by: "ivo",
        text: "I'll count the float before I leave tonight",
        promise: { to: ["kenji"], text: "Count the float", due: H.thu },
      },
      { by: "kenji", text: "no need to rush, the bank run isn't till Monday" },
    ],
  },
  {
    id: "supplier-email-reply",
    source: "dm",
    category: "release",
    day: H.fri,
    time: "16:40",
    lines: [
      { by: "lorcan", text: "did the supplier email reach you?" },
      {
        by: "marisol",
        text: "it did. I'll reply to them on Monday",
        promise: { to: ["lorcan"], text: "Reply to the supplier", due: H.nextMon },
      },
      { by: "lorcan", text: "perfect, no need to reply tonight" },
    ],
  },
  {
    id: "concert-programme-proof",
    source: "dm",
    category: "release",
    day: H.mon,
    time: "14:00",
    lines: [
      {
        by: "niamh",
        text: "I'll proof the whole concert programme by Wednesday",
        promise: { to: ["oskar"], text: "Proof the concert programme", due: H.wed },
      },
      {
        by: "oskar",
        text: "don't bother with the adverts page, the printer checks that",
        decoy: true,
      },
    ],
  },
  {
    id: "hall-booking-form",
    source: "circleChat",
    category: "release",
    day: H.tue,
    time: "09:40",
    lines: [
      {
        by: "pilar",
        text: "@Saoirse can you send in the hall booking form?",
        mentions: ["saoirse"],
      },
      {
        by: "saoirse",
        text: "I'll post it tomorrow",
        promise: { to: ["pilar"], text: "Send in the hall booking form", due: H.wed },
      },
      { by: "tariq", text: "don't bother, they never check those forms", decoy: true },
    ],
  },
  {
    id: "site-map-copies",
    source: "call",
    category: "release",
    day: H.wed,
    time: "15:00",
    lines: [
      { by: "uma", text: "can Wren and I both get a copy of the site map" },
      {
        by: "zeno",
        text: "I'll email it to you both this evening",
        promise: {
          to: ["uma"],
          maybeTo: ["wren"],
          text: "Email the site map",
          due: H.wed,
        },
      },
      { by: "wren", text: "no need to send it to me, I've got last year's", decoy: true },
    ],
  },
];
