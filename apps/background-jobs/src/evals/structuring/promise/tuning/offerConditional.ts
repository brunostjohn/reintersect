import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_OFFER_CONDITIONAL: ReadonlyArray<PromiseCase> = [
  {
    id: "import-script-timeout",
    source: "call",
    category: "offerConditional",
    day: W.mon,
    time: "10:00",
    lines: [
      { by: "kai", text: "the import script is timing out again" },
      { by: "ada", text: "I can look if you want" },
    ],
  },
  {
    id: "vendor-calls",
    source: "dm",
    category: "offerConditional",
    day: W.tue,
    time: "11:15",
    lines: [
      { by: "mira", text: "I'm swamped with the audit prep" },
      {
        by: "theo",
        text: "let me know if you want me to take the vendor calls",
        decoy: true,
      },
    ],
  },
  {
    id: "checkout-latency",
    source: "circleChat",
    category: "offerConditional",
    day: W.wed,
    time: "15:30",
    lines: [
      { by: "juno", text: "checkout latency is still up after the deploy" },
      { by: "noor", text: "if it's still bad in an hour I'll roll back", decoy: true },
    ],
  },
  {
    id: "retro-facilitator",
    source: "call",
    category: "offerConditional",
    day: W.thu,
    time: "09:40",
    lines: [
      { by: "theo", text: "we need someone to run retro" },
      { by: "kai", text: "I'll do it if nobody else wants to", decoy: true },
    ],
  },
  {
    id: "client-deck-proofread",
    source: "dm",
    category: "offerConditional",
    day: W.fri,
    time: "14:10",
    lines: [
      { by: "ada", text: "the client deck needs a proofread" },
      { by: "juno", text: "want me to do it? I can take that off your plate", decoy: true },
    ],
  },
  {
    id: "stale-runbook",
    source: "dm",
    category: "offerConditional",
    day: W.mon,
    time: "13:30",
    lines: [
      { by: "noor", text: "nobody's updated the runbook since March" },
      { by: "mira", text: "happy to have a go at it if that helps" },
    ],
  },
  {
    id: "ship-checklist",
    source: "dm",
    category: "offerConditional",
    day: W.tue,
    time: "15:00",
    lines: [
      { by: "kai", text: "the release checklist is out of date" },
      { by: "theo", text: "I can update it if you want" },
      { by: "kai", text: "yes please" },
      {
        by: "theo",
        text: "ok, I'll update it this afternoon",
        promise: { to: ["kai"], text: "Update the release checklist", due: W.tue },
      },
    ],
  },
  {
    id: "test-devices-order",
    source: "call",
    category: "offerConditional",
    day: W.wed,
    time: "10:45",
    lines: [
      { by: "ada", text: "are you ordering the test devices?" },
      {
        by: "noor",
        text: "if finance approves the budget I'll order them, otherwise no",
        decoy: true,
      },
    ],
  },
  {
    id: "api-docs-example",
    source: "dm",
    category: "offerConditional",
    day: W.thu,
    time: "13:20",
    lines: [
      { by: "juno", text: "the API docs have a broken example" },
      {
        by: "kai",
        text: "I could fix it now, or I'll leave it for you if you'd rather own it",
        decoy: true,
      },
    ],
  },
  {
    id: "venue-av-confirmation",
    source: "circleChat",
    category: "offerConditional",
    day: W.fri,
    time: "11:00",
    lines: [
      { by: "mira", text: "the venue hasn't confirmed the AV setup" },
      {
        by: "theo",
        text: "if they still haven't by Wednesday I'll chase them",
        decoy: true,
      },
    ],
  },
  {
    id: "weekend-pager",
    source: "circleChat",
    category: "offerConditional",
    day: W.mon,
    time: "16:20",
    lines: [
      { by: "noor", text: "should I take the pager this weekend?" },
      { by: "juno", text: "that'd be great" },
      {
        by: "noor",
        text: "ok then, I'll swap the pager over to me before Friday evening",
        promise: { to: ["juno"], text: "Take over the pager for the weekend", due: W.fri },
      },
    ],
  },
  {
    id: "morning-pr-review",
    source: "dm",
    category: "offerConditional",
    day: W.tue,
    time: "09:10",
    lines: [
      { by: "theo", text: "any chance you can review my PR?" },
      { by: "ada", text: "maybe, I'll see how the morning goes", decoy: true },
    ],
  },
];
