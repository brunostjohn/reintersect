import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_GROUP_COUNTERPART: ReadonlyArray<PromiseCase> = [
  {
    id: "on-call-rota-post",
    source: "circleChat",
    category: "groupCounterpart",
    day: W.mon,
    time: "10:00",
    lines: [
      { by: "theo", text: "morning all, quiet weekend on the pager" },
      {
        by: "ada",
        text: "I'll post next week's on-call rota this afternoon",
        promise: {
          to: [],
          maybeTo: ["theo"],
          text: "Post next week's on-call rota",
          due: W.mon,
        },
      },
    ],
  },
  {
    id: "campaign-brief",
    source: "circleChat",
    category: "groupCounterpart",
    day: W.tue,
    time: "11:30",
    lines: [
      {
        by: "kai",
        text: "@Mira can you send me the campaign brief?",
        mentions: ["mira"],
      },
      { by: "juno", text: "anyone up for ramen at 1?" },
      {
        by: "mira",
        text: "I'll send it within the hour",
        promise: {
          to: ["kai"],
          text: "Send Kai the campaign brief",
          due: W.tue,
          time: "12:30",
        },
      },
    ],
  },
  {
    id: "board-appendix-tables",
    source: "circleChat",
    category: "groupCounterpart",
    day: W.wed,
    time: "13:00",
    lines: [
      { by: "noor", text: "the quarterly figures for the board are final" },
      {
        by: "theo",
        text: "@Juno I'll send you the appendix tables tonight",
        mentions: ["juno"],
        promise: { to: ["juno"], text: "Send Juno the appendix tables", due: W.wed },
      },
    ],
  },
  {
    id: "regional-invoices",
    source: "circleChat",
    category: "groupCounterpart",
    day: W.thu,
    time: "10:15",
    lines: [
      { by: "ada", text: "can someone check the EU invoices?" },
      { by: "kai", text: "and the US ones too please" },
      {
        by: "mira",
        text: "I'll check the EU ones today",
        replyTo: 0,
        promise: {
          to: ["ada"],
          maybeTo: ["kai"],
          text: "Check the EU invoices",
          due: W.thu,
        },
      },
    ],
  },
  {
    id: "logo-pack-upload",
    source: "circleChat",
    category: "groupCounterpart",
    day: W.fri,
    time: "09:30",
    lines: [
      { by: "theo", text: "need the logo pack for the print run" },
      { by: "noor", text: "same, I need it for the booth" },
      {
        by: "juno",
        text: "I'll upload the logo pack to the drive by noon",
        promise: {
          to: ["theo", "noor"],
          text: "Upload the logo pack to the drive",
          due: W.fri,
          time: "12:00",
        },
      },
    ],
  },
  {
    id: "wrap-up-notes",
    source: "call",
    category: "groupCounterpart",
    day: W.mon,
    time: "15:00",
    present: ["mira", "theo"],
    lines: [
      { by: "ada", text: "anything else before we wrap" },
      {
        by: "kai",
        text: "I'll circulate the notes and the action list by tomorrow",
        promise: {
          to: [],
          maybeTo: ["ada", "mira", "theo"],
          text: "Circulate the notes and the action list",
          due: W.tue,
        },
      },
    ],
  },
  {
    id: "billing-console-access",
    source: "call",
    category: "groupCounterpart",
    day: W.tue,
    time: "14:00",
    lines: [
      { by: "juno", text: "Noor, did you get access to the billing console" },
      { by: "noor", text: "not yet" },
      {
        by: "theo",
        text: "I'll sort out your access today, Noor",
        promise: { to: ["noor"], text: "Sort out Noor's billing console access", due: W.tue },
      },
    ],
  },
  {
    id: "sandbox-credentials",
    source: "circleChat",
    category: "groupCounterpart",
    day: W.wed,
    time: "10:40",
    lines: [
      { by: "mira", text: "the Fernhill team is waiting on the sandbox credentials" },
      {
        by: "kai",
        text: "I'll email them the credentials now",
        promise: {
          to: [],
          maybeTo: ["mira"],
          text: "Email the sandbox credentials to the Fernhill team",
          softDue: W.wed,
        },
      },
    ],
  },
  {
    id: "staging-data-refresh",
    source: "circleChat",
    category: "groupCounterpart",
    day: W.thu,
    time: "15:30",
    lines: [
      {
        by: "ada",
        text: "@Theo is the staging data refreshed?",
        mentions: ["theo"],
      },
      {
        by: "theo",
        text: "not yet. I'll refresh it after @Kai finishes his load test",
        mentions: ["kai"],
        promise: { to: ["ada"], text: "Refresh the staging data" },
      },
    ],
  },
  {
    id: "docs-build",
    source: "circleChat",
    category: "groupCounterpart",
    day: W.fri,
    time: "13:10",
    lines: [
      { by: "noor", text: "docs build is broken again" },
      { by: "juno", text: "third time this month" },
      {
        by: "mira",
        text: "I'll look into it after lunch",
        promise: {
          to: [],
          maybeTo: ["noor", "juno"],
          text: "Look into the broken docs build",
          due: W.fri,
        },
      },
    ],
  },
  {
    id: "revised-timeline",
    source: "call",
    category: "groupCounterpart",
    day: W.wed,
    time: "11:00",
    lines: [
      { by: "kai", text: "the client wants a revised timeline" },
      { by: "ada", text: "and a cost breakdown" },
      {
        by: "mira",
        text: "okay, I'll get you both of those by Friday",
        promise: {
          to: [],
          maybeTo: ["kai", "ada"],
          text: "Send the revised timeline and the cost breakdown",
          due: W.fri,
        },
      },
    ],
  },
];
