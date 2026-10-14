import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_RENEGOTIATION: ReadonlyArray<PromiseCase> = [
  {
    id: "capacity-report",
    source: "dm",
    category: "renegotiation",
    day: W.tue,
    time: "10:00",
    lines: [
      { by: "kai", text: "I'll send the capacity report Friday" },
      { by: "ada", text: "great" },
      {
        by: "kai",
        text: "actually I can't do Friday, I'll send it Monday instead",
        promise: {
          to: ["ada"],
          text: "Send Ada the capacity report",
          due: W.nextMon,
          replaces: 0,
        },
      },
    ],
  },
  {
    id: "investor-deck",
    source: "call",
    category: "renegotiation",
    day: W.wed,
    time: "09:30",
    lines: [
      { by: "mira", text: "I'll have the investor deck ready by Friday" },
      { by: "theo", text: "any chance of Thursday? the pre-read goes out then" },
      {
        by: "mira",
        text: "ok, Thursday it is, I'll have it done by then",
        promise: {
          to: ["theo"],
          text: "Finish the investor deck",
          due: W.thu,
          replaces: 0,
        },
      },
    ],
  },
  {
    id: "fernhill-onboarding-call",
    source: "dm",
    category: "renegotiation",
    day: W.thu,
    time: "11:00",
    lines: [
      { by: "juno", text: "I'll take the Fernhill onboarding call tomorrow", closedOn: 2 },
      { by: "noor", text: "thanks!" },
      {
        by: "juno",
        text: "sorry, scratch that, I'm double booked and can't take it after all",
      },
    ],
  },
  {
    id: "checkout-postmortem",
    source: "circleChat",
    category: "renegotiation",
    day: W.fri,
    time: "13:00",
    lines: [
      { by: "theo", text: "I'll write the postmortem by Monday", closedOn: 2 },
      { by: "kai", text: "👍" },
      {
        by: "theo",
        text: "update: I'll have to hand this back, I'm out sick from tomorrow",
        decoy: true,
      },
    ],
  },
  {
    id: "pricing-copy",
    source: "dm",
    category: "renegotiation",
    day: W.mon,
    time: "15:00",
    lines: [
      { by: "ada", text: "the pricing copy is coming today, right?" },
      { by: "juno", text: "I'll get it to you today" },
      {
        by: "juno",
        text: "this is slipping, I'll have it for you tomorrow morning instead",
        atMinute: 120,
        promise: {
          to: ["ada"],
          text: "Send Ada the pricing copy",
          due: W.tue,
          replaces: 1,
        },
      },
    ],
  },
  {
    id: "supplier-call",
    source: "call",
    category: "renegotiation",
    day: W.tue,
    time: "13:00",
    lines: [
      { by: "noor", text: "I'll call the supplier at 2" },
      { by: "kai", text: "they're in a meeting until 3" },
      {
        by: "noor",
        text: "ok, I'll call them at 3:30 then",
        promise: {
          to: ["kai"],
          text: "Call the supplier",
          due: W.tue,
          time: "15:30",
          replaces: 0,
        },
      },
    ],
  },
  {
    id: "contract-summary",
    source: "dm",
    category: "renegotiation",
    day: W.wed,
    time: "14:00",
    lines: [
      {
        by: "theo",
        text: "I'll send the contract summary Thursday",
        promise: {
          to: ["mira"],
          text: "Send Mira the contract summary",
          due: W.thu,
          alsoOn: [2],
        },
      },
      { by: "mira", text: "could you do it today instead?" },
      { by: "theo", text: "no can do, Thursday is the earliest" },
    ],
  },
  {
    id: "database-migrations",
    source: "dm",
    category: "renegotiation",
    day: W.thu,
    time: "10:20",
    lines: [
      { by: "kai", text: "I'll migrate both databases this week" },
      { by: "ada", text: "both?" },
      {
        by: "kai",
        text: "ok, realistically I'll do the analytics one by Friday and we park the other",
        promise: {
          to: ["ada"],
          text: "Migrate the analytics database",
          due: W.fri,
          replaces: 0,
        },
      },
    ],
  },
  {
    id: "survey-results",
    source: "dm",
    category: "renegotiation",
    day: W.mon,
    time: "10:00",
    lines: [
      { by: "juno", text: "I'll have the survey results to you Wednesday" },
      { by: "theo", text: "perfect" },
      {
        by: "juno",
        text: "heads up, the vendor is late with the data. I'll have the results to you Friday now",
        atMinute: 1500,
        promise: {
          to: ["theo"],
          text: "Send Theo the survey results",
          due: W.fri,
          replaces: 0,
        },
      },
    ],
  },
  {
    id: "old-brochure",
    source: "dm",
    category: "renegotiation",
    day: W.tue,
    time: "15:30",
    lines: [
      { by: "mira", text: "can you send me last year's brochure?" },
      { by: "noor", text: "I'll dig it out this afternoon", closedOn: 2 },
      { by: "mira", text: "no need any more, found it in the archive" },
    ],
  },
  {
    id: "pricing-experiment",
    source: "circleChat",
    category: "renegotiation",
    day: W.wed,
    time: "11:30",
    lines: [
      { by: "ada", text: "I'll ship the pricing experiment tomorrow" },
      { by: "kai", text: "hold it until after the board meeting on the 21st please" },
      {
        by: "ada",
        text: "ok, I'll ship it on the 22nd then",
        promise: {
          to: ["kai"],
          text: "Ship the pricing experiment",
          due: W.nextThu,
          replaces: 0,
        },
      },
    ],
  },
];
