import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_WEEK as H } from "#evals/structuring/promise/calendar";

export const HELDOUT_COMMITMENTS: ReadonlyArray<PromiseCase> = [
  {
    id: "shift-swap-sheet",
    source: "dm",
    category: "plain",
    day: H.mon,
    time: "09:15",
    lines: [
      { by: "anouk", text: "the shift swap sheet for December isn't up yet" },
      {
        by: "brigid",
        text: "I'll put it up this morning",
        promise: { to: ["anouk"], text: "Put up the December shift swap sheet", due: H.mon },
      },
    ],
  },
  {
    id: "third-floor-toner",
    source: "dm",
    category: "plain",
    day: H.tue,
    time: "13:40",
    lines: [
      { by: "cosimo", text: "we're out of toner on the third floor again, can you order some?" },
      {
        by: "delphine",
        text: "on it",
        promise: { to: ["cosimo"], text: "Order toner for the third floor printer" },
      },
    ],
  },
  {
    id: "grant-budget-table",
    source: "circleChat",
    category: "plain",
    day: H.wed,
    time: "10:05",
    lines: [
      { by: "emrys", text: "the grant application still needs the budget table" },
      {
        by: "farid",
        text: "I will fill in the budget table",
        promise: { to: ["emrys"], text: "Fill in the grant budget table" },
      },
    ],
  },
  {
    id: "visitor-parking-permits",
    source: "call",
    category: "plain",
    day: H.thu,
    time: "15:10",
    lines: [
      { by: "greer", text: "did anyone sort the visitor parking permits?" },
      {
        by: "hallie",
        text: "not yet, but consider it handled",
        promise: { to: ["greer"], text: "Sort the visitor parking permits" },
      },
    ],
  },
  {
    id: "safety-briefing-slides",
    source: "dm",
    category: "plain",
    day: H.fri,
    time: "11:25",
    lines: [
      { by: "ivo", text: "who's updating the safety briefing slides?" },
      {
        by: "kenji",
        text: "me. you'll get the new version before the 2pm briefing",
        promise: {
          to: ["ivo"],
          text: "Send Ivo the updated safety briefing slides",
          due: H.fri,
          time: "14:00",
        },
      },
    ],
  },
  {
    id: "new-starter-welcome-pack",
    source: "circleChat",
    category: "plain",
    day: H.mon,
    time: "14:30",
    lines: [
      { by: "lorcan", text: "new starter on the 16th and no welcome pack yet" },
      {
        by: "marisol",
        text: "let me put one together",
        promise: { to: ["lorcan"], text: "Put together the welcome pack for the new starter" },
      },
    ],
  },
  {
    id: "soil-lab-results",
    source: "call",
    category: "relativeTime",
    day: H.mon,
    time: "10:20",
    lines: [
      { by: "niamh", text: "when will the soil lab results be in?" },
      {
        by: "oskar",
        text: "I'll forward them to you by Thursday",
        promise: { to: ["niamh"], text: "Forward the soil lab results to Niamh", due: H.thu },
      },
    ],
  },
  {
    id: "spring-timetable",
    source: "dm",
    category: "relativeTime",
    day: H.tue,
    time: "09:50",
    lines: [
      { by: "pilar", text: "the spring timetable is holding up room bookings" },
      {
        by: "saoirse",
        text: "will have it finished by the end of the week",
        promise: { to: ["pilar"], text: "Finish the spring timetable", due: H.fri },
      },
    ],
  },
  {
    id: "freight-comparison",
    source: "dm",
    category: "relativeTime",
    day: H.wed,
    time: "22:10",
    zones: { tariq: "Australia/Sydney" },
    lines: [
      { by: "uma", text: "did the freight estimate come back?" },
      {
        by: "tariq",
        text: "it did. I'll send you the comparison this afternoon",
        promise: { to: ["uma"], text: "Send Uma the freight comparison", due: H.thu },
      },
    ],
  },
  {
    id: "archive-room",
    source: "dm",
    category: "relativeTime",
    day: H.thu,
    time: "11:00",
    lines: [
      { by: "wren", text: "can you unlock the archive room?" },
      {
        by: "zeno",
        text: "sure, I'll be down shortly",
        promise: { to: ["wren"], text: "Unlock the archive room", softDue: H.thu },
      },
    ],
  },
  {
    id: "booking-system-replacement",
    source: "circleChat",
    category: "relativeTime",
    day: H.fri,
    time: "10:45",
    lines: [
      { by: "anouk", text: "are we ever replacing the booking system?" },
      {
        by: "cosimo",
        text: "I'll scope a replacement next quarter",
        promise: { to: ["anouk"], text: "Scope a replacement for the booking system" },
      },
    ],
  },
  {
    id: "grant-report",
    source: "dm",
    category: "relativeTime",
    day: H.mon,
    time: "03:30",
    zones: { delphine: "America/New_York" },
    lines: [
      { by: "emrys", text: "is the grant report ready?" },
      {
        by: "delphine",
        text: "nearly. I'll send it tomorrow",
        atMinute: 2,
        promise: { to: ["emrys"], text: "Send Emrys the grant report", due: H.mon },
      },
    ],
  },
  {
    id: "insurance-renewal-form",
    source: "call",
    category: "relativeTime",
    day: H.tue,
    time: "14:15",
    lines: [
      { by: "farid", text: "the insurance renewal form is due soon" },
      {
        by: "greer",
        text: "I'll post it on the 18th",
        promise: { to: ["farid"], text: "Post the insurance renewal form", due: H.nextWed },
      },
    ],
  },
  {
    id: "saturday-volunteers",
    source: "dm",
    category: "relativeTime",
    day: H.wed,
    time: "19:05",
    lines: [
      { by: "hallie", text: "the volunteer list for Saturday is still missing three names" },
      {
        by: "ivo",
        text: "I'll ring round tonight and fill the gaps",
        promise: {
          to: ["hallie"],
          text: "Ring round and fill the gaps in the volunteer list",
          due: H.wed,
          time: "21:00",
        },
      },
    ],
  },
];
