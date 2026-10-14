import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_THIRD_PARTY: ReadonlyArray<PromiseCase> = [
  {
    id: "venue-shortlist",
    source: "dm",
    category: "thirdParty",
    day: W.mon,
    time: "09:20",
    lines: [
      { by: "mira", text: "where's the venue shortlist?" },
      { by: "ada", text: "Kai will send it this afternoon" },
    ],
  },
  {
    id: "staging-login-500s",
    source: "circleChat",
    category: "thirdParty",
    day: W.tue,
    time: "10:10",
    lines: [
      { by: "theo", text: "login is throwing 500s on staging" },
      { by: "noor", text: "Juno will fix it, she broke it 😄", decoy: true },
    ],
  },
  {
    id: "data-model-review",
    source: "call",
    category: "thirdParty",
    day: W.wed,
    time: "14:00",
    lines: [
      { by: "kai", text: "who can review the data model?" },
      { by: "ada", text: "Theo will look at it tomorrow", decoy: true },
    ],
  },
  {
    id: "fernhill-ticket",
    source: "circleChat",
    category: "thirdParty",
    day: W.thu,
    time: "11:30",
    lines: [
      { by: "juno", text: "is anyone handling the Fernhill ticket?" },
      { by: "kai", text: "I think Mira is on it", decoy: true },
    ],
  },
  {
    id: "nightly-backups",
    source: "call",
    category: "thirdParty",
    day: W.fri,
    time: "13:45",
    lines: [
      { by: "theo", text: "did the backups run last night?" },
      { by: "juno", text: "no idea, Noor will check when she's in", decoy: true },
    ],
  },
  {
    id: "signed-nda",
    source: "dm",
    category: "thirdParty",
    day: W.mon,
    time: "15:30",
    lines: [
      { by: "mira", text: "I still don't have the signed NDA" },
      {
        by: "ada",
        text: "I'll ask Kai to send it to you today",
        promise: { to: ["mira"], text: "Ask Kai to send Mira the signed NDA", due: W.mon },
      },
    ],
  },
  {
    id: "webinar-changelog",
    source: "call",
    category: "thirdParty",
    day: W.tue,
    time: "12:00",
    lines: [
      { by: "juno", text: "the changelog has to go out before the webinar" },
      {
        by: "noor",
        text: "I'll make sure Theo publishes it by Thursday",
        promise: {
          to: ["juno"],
          text: "Make sure Theo publishes the changelog",
          due: W.thu,
        },
      },
    ],
  },
  {
    id: "friday-support-cover",
    source: "circleChat",
    category: "thirdParty",
    day: W.wed,
    time: "09:50",
    lines: [
      { by: "theo", text: "who's covering support on Friday?" },
      { by: "mira", text: "Ada said she'll take it" },
    ],
  },
  {
    id: "settings-icons",
    source: "circleChat",
    category: "thirdParty",
    day: W.thu,
    time: "16:00",
    lines: [
      { by: "kai", text: "can design get us the settings icons this week?" },
      { by: "juno", text: "Noor will do the icons, I'm out until Monday", decoy: true },
    ],
  },
  {
    id: "monday-demo",
    source: "dm",
    category: "thirdParty",
    day: W.fri,
    time: "10:30",
    lines: [
      { by: "mira", text: "someone has to run the demo on Monday" },
      {
        by: "theo",
        text: "Kai can do it, I'll let him know",
        promise: { to: ["mira"], text: "Let Kai know he is running the demo on Monday" },
      },
    ],
  },
  {
    id: "data-export-wednesday",
    source: "dm",
    category: "thirdParty",
    day: W.mon,
    time: "11:40",
    lines: [
      { by: "noor", text: "is the data export ready?" },
      {
        by: "ada",
        text: 'not yet. Kai told me "I will have it done by Wednesday"',
        decoy: true,
      },
    ],
  },
  {
    id: "extra-seats",
    source: "circleChat",
    category: "thirdParty",
    day: W.tue,
    time: "14:20",
    lines: [
      { by: "juno", text: "are we buying the extra seats?" },
      { by: "theo", text: "Mira's on it, she'll decide after the budget call", decoy: true },
    ],
  },
];
