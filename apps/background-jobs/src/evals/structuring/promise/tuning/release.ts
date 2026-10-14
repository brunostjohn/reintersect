import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_RELEASE: ReadonlyArray<PromiseCase> = [
  {
    id: "invoice-batch",
    source: "dm",
    category: "release",
    day: W.tue,
    time: "10:00",
    lines: [
      { by: "ada", text: "can you send me the Q3 invoice batch?" },
      { by: "theo", text: "I'll pull it together this afternoon", closedOn: 2 },
      { by: "ada", text: "no need any more, finance already sent it over" },
    ],
  },
  {
    id: "flaky-deploy-job",
    source: "circleChat",
    category: "release",
    day: W.wed,
    time: "14:00",
    lines: [
      {
        by: "juno",
        text: "@Kai can you look at the flaky deploy job?",
        mentions: ["kai"],
      },
      { by: "kai", text: "I'll dig into it after lunch", closedOn: 2 },
      { by: "juno", text: "don't bother, it was my branch, fixed now" },
    ],
  },
  {
    id: "workshop-slides",
    source: "call",
    category: "release",
    day: W.thu,
    time: "11:00",
    lines: [
      { by: "mira", text: "could you send me the workshop slides" },
      { by: "noor", text: "sure, I'll send them after this", closedOn: 2 },
      { by: "mira", text: "oh never mind, I just found them in the shared drive" },
    ],
  },
  {
    id: "review-room",
    source: "circleChat",
    category: "release",
    day: W.mon,
    time: "15:00",
    lines: [
      { by: "ada", text: "we need a room for Thursday's review" },
      { by: "theo", text: "I'll book the big room", closedOn: 2 },
      { by: "ada", text: "no need, we've moved it online" },
      { by: "theo", text: "ok, one less thing" },
    ],
  },
  {
    id: "budget-reforecast",
    source: "dm",
    category: "release",
    day: W.tue,
    time: "15:00",
    lines: [
      {
        by: "kai",
        text: "I'll get the budget reforecast to you tonight",
        promise: { to: ["ada"], text: "Send Ada the budget reforecast", due: W.tue },
      },
      { by: "ada", text: "no need to rush, any time today works" },
    ],
  },
  {
    id: "contract-comments",
    source: "dm",
    category: "release",
    day: W.wed,
    time: "16:30",
    lines: [
      { by: "mira", text: "can you send me your comments on the contract draft?" },
      {
        by: "noor",
        text: "I'll send my comments by Friday",
        promise: { to: ["mira"], text: "Send Mira comments on the contract draft", due: W.fri },
      },
      { by: "mira", text: "great. no need to reply tonight by the way, I'm logging off" },
    ],
  },
  {
    id: "board-report-format",
    source: "circleChat",
    category: "release",
    day: W.tue,
    time: "09:20",
    lines: [
      { by: "juno", text: "the board report needs formatting before it goes out" },
      {
        by: "theo",
        text: "I'll have it formatted by Thursday",
        promise: { to: ["juno"], text: "Format the board report", due: W.thu },
      },
      {
        by: "juno",
        text: "thanks. don't bother with the cover page, we never print it",
        decoy: true,
      },
    ],
  },
  {
    id: "sales-deck-appendix",
    source: "dm",
    category: "release",
    day: W.mon,
    time: "11:00",
    lines: [
      {
        by: "kai",
        text: "I'll send you the sales deck with the appendix tomorrow",
        promise: { to: ["mira"], text: "Send Mira the sales deck", due: W.tue },
      },
      { by: "mira", text: "never mind the appendix, just the deck is fine", decoy: true },
    ],
  },
  {
    id: "pricing-faq-update",
    source: "circleChat",
    category: "release",
    day: W.wed,
    time: "10:00",
    lines: [
      {
        by: "ada",
        text: "@Kai can you update the pricing FAQ this week?",
        mentions: ["kai"],
      },
      {
        by: "kai",
        text: "I'll update it by Thursday",
        promise: { to: ["ada"], text: "Update the pricing FAQ", due: W.thu },
      },
      { by: "theo", text: "honestly don't bother, nobody reads the FAQ", decoy: true },
    ],
  },
  {
    id: "offsite-agenda",
    source: "circleChat",
    category: "release",
    day: W.mon,
    time: "09:30",
    lines: [
      { by: "mira", text: "can someone send round the offsite agenda?" },
      { by: "juno", text: "I need it too, for the travel bookings" },
      {
        by: "ada",
        text: "I'll send it to you both this afternoon",
        promise: {
          to: ["mira"],
          maybeTo: ["juno"],
          text: "Send round the offsite agenda",
          due: W.mon,
        },
      },
      { by: "juno", text: "I don't need it any more, travel is booked", decoy: true },
    ],
  },
  {
    id: "venue-shortlist-share",
    source: "call",
    category: "release",
    day: W.tue,
    time: "14:30",
    lines: [
      { by: "theo", text: "can you share the venue shortlist with me and Noor" },
      {
        by: "kai",
        text: "I'll send it to you both today",
        promise: {
          to: ["theo"],
          maybeTo: ["noor"],
          text: "Share the venue shortlist",
          due: W.tue,
        },
      },
      { by: "noor", text: "no need to send it my way, I've seen it already", decoy: true },
    ],
  },
  {
    id: "action-items-writeup",
    source: "call",
    category: "release",
    day: W.fri,
    time: "10:00",
    lines: [
      { by: "noor", text: "can you write up the action items" },
      {
        by: "kai",
        text: "I'll write them up tonight",
        promise: { to: ["noor"], text: "Write up the action items", due: W.fri },
      },
      { by: "noor", text: "no need to rush on that, honestly" },
    ],
  },
];
