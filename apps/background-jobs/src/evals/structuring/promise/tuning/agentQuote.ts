import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_AGENT_QUOTE: ReadonlyArray<PromiseCase> = [
  {
    id: "late-contract",
    source: "dm",
    category: "agentQuote",
    day: W.mon,
    time: "11:30",
    present: ["mira"],
    lines: [
      {
        by: "ada",
        text: 'Kai said "I\'ll send the contract Friday" and that was two weeks ago',
        decoy: true,
      },
    ],
  },
  {
    id: "agency-report-email",
    source: "circleChat",
    category: "agentQuote",
    day: W.tue,
    time: "09:20",
    lines: [
      {
        by: "theo",
        text: "> I'll have the report ready by Monday\nthat's from the agency's email last week. has anyone seen it?",
        decoy: true,
      },
    ],
  },
  {
    id: "deploy-bot-retry",
    source: "circleChat",
    category: "agentQuote",
    day: W.wed,
    time: "10:50",
    lines: [
      {
        by: "juno",
        text: 'the deploy bot says "I will retry in 10 minutes" and then never does',
        decoy: true,
      },
    ],
  },
  {
    id: "recap-ownership",
    source: "circleChat",
    category: "agentQuote",
    day: W.thu,
    time: "13:40",
    lines: [
      {
        by: "noor",
        text: "Reintersect's recap says Mira is on it, is that still true?",
        decoy: true,
      },
    ],
  },
  {
    id: "support-macro-wording",
    source: "dm",
    category: "agentQuote",
    day: W.fri,
    time: "11:10",
    present: ["theo"],
    lines: [
      {
        by: "kai",
        text: 'the support macro literally reads "I\'ll get back to you within 24 hours". we should soften that',
        decoy: true,
      },
    ],
  },
  {
    id: "out-of-office-reply",
    source: "dm",
    category: "agentQuote",
    day: W.mon,
    time: "14:40",
    present: ["juno"],
    lines: [
      {
        by: "mira",
        text: "got her auto-reply: \"I'm on leave, I will respond when I'm back on the 19th\"",
        decoy: true,
      },
    ],
  },
  {
    id: "pricing-rfc-review",
    source: "circleChat",
    category: "agentQuote",
    day: W.tue,
    time: "15:10",
    lines: [
      { by: "theo", text: "who's reviewing the pricing RFC?" },
      {
        by: "ada",
        text: "Kai wrote \"I'll review it tomorrow\". fine, I'll do the second pass after him on Thursday",
        promise: {
          to: ["theo"],
          text: "Do the second review pass on the pricing RFC",
          due: W.thu,
        },
      },
    ],
  },
  {
    id: "ship-notes-proofread",
    source: "circleChat",
    category: "agentQuote",
    day: W.wed,
    time: "09:10",
    lines: [
      {
        by: "mira",
        text: "@Reintersect can you draft the release notes?",
        mentions: ["reintersect"],
      },
      {
        by: "reintersect",
        text: "I'll draft the release notes and post them here within the hour",
      },
      {
        by: "theo",
        text: "nice. I'll proofread them before lunch",
        promise: {
          to: [],
          maybeTo: ["mira"],
          text: "Proofread the release notes",
          due: W.wed,
          time: "12:00",
        },
      },
    ],
  },
  {
    id: "office-heating",
    source: "dm",
    category: "agentQuote",
    day: W.thu,
    time: "10:30",
    lines: [
      {
        by: "noor",
        text: 'forwarding what the landlord wrote: "I will fix the heating before the weekend"',
        decoy: true,
      },
      { by: "kai", text: "finally" },
    ],
  },
  {
    id: "tax-forms",
    source: "dm",
    category: "agentQuote",
    day: W.fri,
    time: "13:20",
    present: ["ada"],
    lines: [
      {
        by: "theo",
        text: 'to quote myself from Monday: "I\'ll have the tax forms filed by Wednesday". they were filed Tuesday, for the record',
        decoy: true,
      },
    ],
  },
  {
    id: "meeting-notetaker",
    source: "circleChat",
    category: "agentQuote",
    day: W.mon,
    time: "15:20",
    lines: [
      { by: "juno", text: "do we need someone on notes?" },
      {
        by: "kai",
        text: "no need, the notetaker bot will do it and post the summary",
        decoy: true,
      },
    ],
  },
];
