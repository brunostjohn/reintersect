import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_PLAIN: ReadonlyArray<PromiseCase> = [
  {
    id: "launch-deck",
    source: "dm",
    category: "plain",
    day: W.tue,
    time: "14:05",
    lines: [
      { by: "ada", text: "can you send me the launch deck?" },
      {
        by: "kai",
        text: "I'll send the deck tonight",
        promise: { to: ["ada"], text: "Send the launch deck to Ada", due: W.tue },
      },
    ],
  },
  {
    id: "invoice-export-vat",
    source: "dm",
    category: "plain",
    day: W.mon,
    time: "10:12",
    lines: [
      { by: "mira", text: "can you add the VAT column to the invoice export?" },
      {
        by: "theo",
        text: "will do",
        promise: { to: ["mira"], text: "Add the VAT column to the invoice export" },
      },
    ],
  },
  {
    id: "staging-cert",
    source: "circleChat",
    category: "plain",
    day: W.wed,
    time: "09:30",
    lines: [
      { by: "juno", text: "staging cert expires next week, someone needs to rotate it" },
      {
        by: "noor",
        text: "I will rotate the staging cert",
        promise: { to: ["juno"], text: "Rotate the staging cert" },
      },
    ],
  },
  {
    id: "onboarding-trial-copy",
    source: "dm",
    category: "plain",
    day: W.thu,
    time: "11:00",
    lines: [
      { by: "ada", text: "the onboarding copy still says 14 day trial, can you fix it?" },
      {
        by: "mira",
        text: "on it",
        promise: { to: ["ada"], text: "Fix the trial length in the onboarding copy" },
      },
    ],
  },
  {
    id: "quarterly-numbers",
    source: "dm",
    category: "plain",
    day: W.mon,
    time: "15:20",
    lines: [
      { by: "kai", text: "do we have the quarterly numbers yet?" },
      {
        by: "noor",
        text: "not yet. you'll have them by 3 tomorrow",
        promise: {
          to: ["kai"],
          text: "Send Kai the quarterly numbers",
          due: W.tue,
          time: "15:00",
        },
      },
    ],
  },
  {
    id: "design-review-notes",
    source: "circleChat",
    category: "plain",
    day: W.tue,
    time: "16:40",
    lines: [
      { by: "theo", text: "who's writing up the design review?" },
      {
        by: "ada",
        text: "I've got this, the notes will be in the doc",
        promise: { to: ["theo"], text: "Write up the design review notes" },
      },
    ],
  },
  {
    id: "flaky-checkout-test",
    source: "dm",
    category: "plain",
    day: W.wed,
    time: "13:15",
    lines: [
      { by: "juno", text: "the checkout test flaked again on main, can you dig into it?" },
      {
        by: "kai",
        text: "leave it with me",
        promise: { to: ["juno"], text: "Look into the flaky checkout test" },
      },
    ],
  },
  {
    id: "pricing-header-typo",
    source: "dm",
    category: "plain",
    day: W.fri,
    time: "09:05",
    lines: [
      { by: "noor", text: "there's a typo in the pricing page header" },
      {
        by: "mira",
        text: "I'm going to fix that right after standup",
        promise: {
          to: ["noor"],
          text: "Fix the typo in the pricing page header",
          softDue: W.fri,
        },
      },
    ],
  },
  {
    id: "vendor-contract",
    source: "call",
    category: "plain",
    day: W.thu,
    time: "10:30",
    lines: [
      { by: "theo", text: "legal wants the signed vendor contract" },
      {
        by: "ada",
        text: "I will get the signed contract over to legal",
        promise: { to: ["theo"], text: "Get the signed vendor contract to legal" },
      },
    ],
  },
  {
    id: "v42-notes-draft",
    source: "circleChat",
    category: "plain",
    day: W.mon,
    time: "13:00",
    lines: [
      { by: "mira", text: "release notes for 4.2 aren't started" },
      {
        by: "juno",
        text: "let me draft them",
        promise: { to: ["mira"], text: "Draft the 4.2 release notes" },
      },
    ],
  },
  {
    id: "fernhill-callback",
    source: "dm",
    category: "plain",
    day: W.tue,
    time: "08:45",
    lines: [
      { by: "kai", text: "Fernhill asked for a callback about the outage" },
      {
        by: "noor",
        text: "consider it done, I'll ring them before lunch",
        promise: {
          to: ["kai"],
          text: "Call Fernhill back about the outage",
          due: W.tue,
          time: "12:00",
        },
      },
    ],
  },
  {
    id: "restore-drill",
    source: "call",
    category: "plain",
    day: W.wed,
    time: "15:50",
    lines: [
      { by: "ada", text: "we never ran the restore drill this quarter" },
      {
        by: "theo",
        text: "taking this, will report back",
        promise: { to: ["ada"], text: "Run the backup restore drill and report back" },
      },
    ],
  },
];
