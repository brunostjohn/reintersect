import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_UNNAMED: ReadonlyArray<PromiseCase> = [
  {
    id: "larkspur-quote",
    source: "dm",
    category: "plain",
    day: W.tue,
    time: "15:30",
    lines: [
      { by: "kai", text: "Dana at Larkspur still hasn't seen the revised quote" },
      {
        by: "ada",
        text: "ugh, I'll email her tonight",
        promise: {
          to: ["kai"],
          text: "Email Dana at Larkspur the revised quote",
          names: ["Dana", "quote"],
          due: W.tue,
        },
      },
    ],
  },
  {
    id: "billing-page-spinner",
    source: "circleChat",
    category: "plain",
    day: W.wed,
    time: "11:00",
    lines: [
      { by: "theo", text: "the billing page just spins forever for anyone on the annual plan" },
      {
        by: "mira",
        text: "on it, I'll dig into this after lunch",
        promise: {
          to: ["theo"],
          text: "Find out why the billing page spins forever on the annual plan",
          names: ["billing"],
          due: W.wed,
        },
      },
    ],
  },
  {
    id: "brochure-for-printer",
    source: "dm",
    category: "acceptance",
    day: W.thu,
    time: "09:40",
    lines: [
      { by: "noor", text: "can you send the new version of the brochure to the printer?" },
      {
        by: "juno",
        text: "yep, will send the new one over tomorrow",
        promise: {
          to: ["noor"],
          text: "Send the new brochure to the printer",
          names: ["brochure", "printer"],
          due: W.fri,
        },
      },
    ],
  },
  {
    id: "halvorsen-summary",
    source: "call",
    category: "plain",
    day: W.mon,
    time: "15:00",
    lines: [
      {
        by: "ada",
        text: "Halvorsen, the pilot customer, wants a summary of what we changed since the last call",
      },
      {
        by: "kai",
        text: "right, I'll write that up for them",
        promise: {
          to: ["ada"],
          text: "Write up a summary of the changes for Halvorsen",
          names: ["Halvorsen", "summary"],
        },
      },
    ],
  },
  {
    id: "agency-board-access",
    source: "circleChat",
    category: "plain",
    day: W.tue,
    time: "10:15",
    lines: [
      { by: "juno", text: "Pavel from the agency is asking for access to the analytics board" },
      {
        by: "theo",
        text: "I'll give him access",
        promise: {
          to: ["juno"],
          text: "Give Pavel access to the analytics board",
          names: ["Pavel", "analytics"],
        },
      },
    ],
  },
  {
    id: "pdf-export-report",
    source: "dm",
    category: "plain",
    day: W.fri,
    time: "14:00",
    lines: [
      { by: "mira", text: "did you see the bug report Sami filed about PDF exports?" },
      {
        by: "noor",
        text: "yeah, I'll reply to him today",
        promise: {
          to: ["mira"],
          text: "Reply to Sami about his PDF export bug report",
          names: ["Sami", "export"],
          due: W.fri,
        },
      },
    ],
  },
];
