import type { PromiseCase } from "#evals/structuring/promise/types";
import { HELDOUT_WEEK as H } from "#evals/structuring/promise/calendar";

export const HELDOUT_REPLIES: ReadonlyArray<PromiseCase> = [
  {
    id: "hall-keys",
    source: "dm",
    category: "acceptance",
    day: H.thu,
    time: "09:00",
    lines: [
      { by: "hallie", text: "can you drop the keys back by Saturday?" },
      {
        by: "kenji",
        text: "yes",
        promise: { to: ["hallie"], text: "Drop the keys back", due: H.sat },
      },
    ],
  },
  {
    id: "newsletter-proof",
    source: "dm",
    category: "acceptance",
    day: H.fri,
    time: "10:30",
    lines: [
      { by: "lorcan", text: "can you proof the newsletter by Monday?" },
      {
        by: "niamh",
        text: "will do",
        promise: { to: ["lorcan"], text: "Proof the newsletter", due: H.nextMon },
      },
    ],
  },
  {
    id: "alarm-panel-reset",
    source: "circleChat",
    category: "acceptance",
    day: H.mon,
    time: "13:20",
    lines: [
      {
        by: "marisol",
        text: "@Oskar can you reset the alarm panel?",
        mentions: ["oskar"],
      },
      {
        by: "oskar",
        text: "on it",
        promise: { to: ["marisol"], text: "Reset the alarm panel" },
      },
    ],
  },
  {
    id: "allergy-list",
    source: "call",
    category: "acceptance",
    day: H.tue,
    time: "11:05",
    lines: [
      { by: "pilar", text: "I need the allergy list by Wednesday lunchtime, can you manage that?" },
      {
        by: "tariq",
        text: "sure, I'll get it to you by then",
        promise: {
          to: ["pilar"],
          text: "Send Pilar the allergy list",
          due: H.wed,
          time: "12:00",
        },
      },
    ],
  },
  {
    id: "front-desk-cover",
    source: "call",
    category: "acceptance",
    day: H.wed,
    time: "14:25",
    lines: [
      { by: "saoirse", text: "can you cover the front desk on Friday?" },
      { by: "uma", text: "I can't, I've got the dentist" },
    ],
  },
  {
    id: "seating-plan-print",
    source: "circleChat",
    category: "acceptance",
    day: H.thu,
    time: "15:00",
    lines: [
      {
        by: "wren",
        text: "@Zeno can you print the seating plan by Friday?",
        mentions: ["zeno"],
      },
      {
        by: "anouk",
        text: "Zeno's off sick, I'll print it",
        promise: {
          to: ["wren"],
          maybeTo: ["zeno"],
          text: "Print the seating plan",
          due: H.fri,
        },
      },
    ],
  },
  {
    id: "supplier-invoice",
    source: "dm",
    category: "acceptance",
    day: H.fri,
    time: "09:45",
    lines: [
      { by: "brigid", text: "can you send me the supplier's invoice?" },
      { by: "cosimo", text: "the October one or the November one?" },
    ],
  },
  {
    id: "costume-fittings",
    source: "dm",
    category: "renegotiation",
    day: H.mon,
    time: "10:00",
    lines: [
      { by: "delphine", text: "I'll have the costume fittings scheduled by Wednesday" },
      { by: "emrys", text: "lovely" },
      {
        by: "delphine",
        text: "small change, two of the cast are away. I'll have them scheduled by Friday instead",
        promise: {
          to: ["emrys"],
          text: "Schedule the costume fittings",
          due: H.fri,
          replaces: 0,
        },
      },
    ],
  },
  {
    id: "saturday-minibus",
    source: "dm",
    category: "renegotiation",
    day: H.tue,
    time: "13:00",
    lines: [
      { by: "farid", text: "I'll drive the minibus on Saturday", closedOn: 2 },
      { by: "greer", text: "brilliant, thank you" },
      {
        by: "farid",
        text: "bad news, my licence check hasn't come back, so I can't drive it after all",
      },
    ],
  },
  {
    id: "rehearsal-schedule",
    source: "circleChat",
    category: "renegotiation",
    day: H.wed,
    time: "09:45",
    lines: [
      { by: "hallie", text: "I'll send out the rehearsal schedule on Friday" },
      { by: "ivo", text: "could it be Thursday? people are booking trains" },
      {
        by: "hallie",
        text: "fair enough, I'll send it Thursday",
        promise: {
          to: ["ivo"],
          text: "Send out the rehearsal schedule",
          due: H.thu,
          replaces: 0,
        },
      },
    ],
  },
  {
    id: "label-printer-loan",
    source: "dm",
    category: "renegotiation",
    day: H.thu,
    time: "14:30",
    lines: [
      { by: "kenji", text: "can you lend me the label printer?" },
      { by: "lorcan", text: "I'll bring it in tomorrow", closedOn: 2 },
      { by: "kenji", text: "no need now, found one in the cupboard" },
    ],
  },
  {
    id: "cash-float-count",
    source: "call",
    category: "renegotiation",
    day: H.fri,
    time: "11:00",
    lines: [
      {
        by: "marisol",
        text: "I'll have the float counted by Monday",
        promise: {
          to: ["niamh"],
          text: "Count the cash float",
          due: H.nextMon,
          alsoOn: [2],
        },
      },
      { by: "niamh", text: "any chance of today?" },
      { by: "marisol", text: "not today, Monday's the best I can do" },
    ],
  },
];
