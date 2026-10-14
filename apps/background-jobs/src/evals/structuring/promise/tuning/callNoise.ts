import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_CALL_NOISE: ReadonlyArray<PromiseCase> = [
  {
    id: "churn-numbers",
    source: "call",
    category: "callNoise",
    day: W.tue,
    time: "10:00",
    lines: [
      { by: "mira", text: "so the, um, the churn numbers, do we have those" },
      {
        by: "kai",
        text: "um, yeah, I'll, uh, I'll send those over right after this call",
        promise: { to: ["mira"], text: "Send Mira the churn numbers", softDue: W.tue },
      },
    ],
  },
  {
    id: "pricing-sheet-update",
    source: "call",
    category: "callNoise",
    day: W.wed,
    time: "14:00",
    lines: [
      { by: "theo", text: "can we get the pricing sheet updated" },
      {
        by: "ada",
        text: "yeah I'll send the",
        promise: { to: ["theo"], text: "Send Theo the updated pricing sheet", due: W.thu },
      },
      { by: "ada", text: "updated pricing sheet tomorrow morning" },
    ],
  },
  {
    id: "onboarding-doc-owner",
    source: "call",
    category: "callNoise",
    day: W.thu,
    time: "11:00",
    lines: [
      { by: "juno", text: "who's taking the onboarding doc" },
      { by: "noor", text: "I'll take the..." },
      { by: "juno", text: "sorry, go ahead" },
      {
        by: "noor",
        text: "no worries. I'll take the onboarding doc and have it done by Wednesday",
        promise: {
          to: ["juno"],
          text: "Finish the onboarding doc",
          due: W.nextWed,
          alsoOn: [1],
        },
      },
    ],
  },
  {
    id: "roadmap-screen-share",
    source: "call",
    category: "callNoise",
    day: W.mon,
    time: "09:30",
    lines: [
      { by: "kai", text: "can everyone see the roadmap" },
      { by: "theo", text: "not yet" },
      { by: "kai", text: "okay let me share my screen, one sec", decoy: true },
    ],
  },
  {
    id: "retention-chart-tab",
    source: "call",
    category: "callNoise",
    day: W.tue,
    time: "15:00",
    lines: [
      { by: "ada", text: "where's that retention chart" },
      { by: "mira", text: "hang on, let me just find the tab, there it is", decoy: true },
    ],
  },
  {
    id: "noisy-alerting",
    source: "call",
    category: "callNoise",
    day: W.wed,
    time: "10:30",
    lines: [
      { by: "noor", text: "the alerting is noisy" },
      {
        by: "juno",
        text: "yeah I'll, I mean, we should probably, you know, look at that at some point",
        decoy: true,
      },
    ],
  },
  {
    id: "sync-job-restart",
    source: "call",
    category: "callNoise",
    day: W.thu,
    time: "16:00",
    lines: [
      { by: "theo", text: "Kai can you restart the sync job after this" },
      {
        by: "kai",
        text: "yeah yeah, on it",
        promise: { to: ["theo"], text: "Restart the sync job", softDue: W.thu },
      },
    ],
  },
  {
    id: "monthly-numbers",
    source: "call",
    category: "callNoise",
    day: W.fri,
    time: "11:30",
    lines: [
      {
        by: "mira",
        text: "I will say the numbers look a lot better than last month",
        decoy: true,
      },
      { by: "ada", text: "mm-hm" },
    ],
  },
  {
    id: "vendor-date-on-mute",
    source: "call",
    category: "callNoise",
    day: W.mon,
    time: "14:00",
    lines: [
      { by: "juno", text: "Noor are you there" },
      { by: "noor", text: "sorry, I was on mute, I'll go again", decoy: true },
      { by: "noor", text: "the vendor confirmed the date" },
    ],
  },
  {
    id: "security-review-form",
    source: "call",
    category: "callNoise",
    day: W.tue,
    time: "11:00",
    lines: [
      { by: "kai", text: "we need the security questionnaire back" },
      {
        by: "ada",
        text: "I'll fill in the technical part",
        promise: {
          to: ["kai"],
          maybeTo: ["theo"],
          text: "Fill in the technical part of the security questionnaire",
        },
      },
      { by: "theo", text: "and the legal part is with Mira" },
      { by: "ada", text: "right" },
    ],
  },
  {
    id: "renewal-estimate",
    source: "call",
    category: "callNoise",
    day: W.wed,
    time: "16:30",
    lines: [
      {
        by: "noor",
        text: "I'll get the renewal estimate to you Thursday",
        promise: {
          to: ["mira"],
          text: "Send Mira the renewal estimate",
          due: W.thu,
        },
      },
      { by: "mira", text: "Tuesday?" },
      { by: "noor", text: "no, Thursday, Thursday this week" },
    ],
  },
  {
    id: "schema-freeze-plan",
    source: "call",
    category: "callNoise",
    day: W.thu,
    time: "09:00",
    lines: [
      { by: "theo", text: "so the plan is to freeze the schema on Monday" },
      { by: "juno", text: "mm-hm" },
      { by: "kai", text: "yeah" },
      { by: "theo", text: "and then we run the migration Tuesday night" },
    ],
  },
  {
    id: "q4-plan-circulation",
    source: "call",
    category: "callNoise",
    day: W.fri,
    time: "14:00",
    lines: [
      {
        by: "ada",
        text: "I'll send round the",
        promise: {
          to: [],
          maybeTo: ["kai"],
          text: "Send round the Q4 plan",
          due: W.nextMon,
          alsoOn: [2],
        },
      },
      { by: "kai", text: "sorry, is that the Q4 plan?" },
      { by: "ada", text: "the Q4 plan, yeah, by end of day Monday" },
    ],
  },
];
