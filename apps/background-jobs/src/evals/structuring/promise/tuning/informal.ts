import type { PromiseCase } from "#evals/structuring/promise/types";
import { TUNING_WEEK as W } from "#evals/structuring/promise/calendar";

export const TUNING_INFORMAL: ReadonlyArray<PromiseCase> = [
  {
    id: "friday-call-materials",
    source: "dm",
    category: "informal",
    day: W.tue,
    time: "19:40",
    lines: [
      { by: "kai", text: "the friday call with the client is confirmed" },
      {
        by: "ada",
        text: "im also going to send u the materials u need for the friday call tmrw! hope they help!",
        promise: { to: ["kai"], text: "Send Kai the materials for the Friday call", due: W.wed },
      },
    ],
  },
  {
    id: "van-keys-reception",
    source: "circleChat",
    category: "informal",
    day: W.mon,
    time: "11:20",
    lines: [
      { by: "juno", text: "someone needs to pick up the van keys from reception" },
      {
        by: "theo",
        text: "im gonna grab them after lunch",
        promise: { to: ["juno"], text: "Pick up the van keys from reception", softDue: W.mon },
      },
    ],
  },
  {
    id: "vendor-redlines",
    source: "circleChat",
    category: "informal",
    day: W.wed,
    time: "15:05",
    lines: [
      { by: "mira", text: "the vendor redlines are back and legal hasn't seen them" },
      {
        by: "kai",
        text: "imma ping legal about it",
        promise: { to: ["mira"], text: "Ping legal about the vendor redlines" },
      },
    ],
  },
  {
    id: "board-deck-over",
    source: "dm",
    category: "informal",
    day: W.thu,
    time: "14:30",
    lines: [
      { by: "noor", text: "do u have the board deck?" },
      {
        by: "juno",
        text: "ill send it over tonight",
        promise: { to: ["noor"], text: "Send Noor the board deck", due: W.thu },
      },
    ],
  },
  {
    id: "pagination-review",
    source: "circleChat",
    category: "informal",
    day: W.tue,
    time: "16:00",
    lines: [
      { by: "mira", text: "can someone review my pagination PR?" },
      {
        by: "juno",
        text: "will look tonight",
        promise: { to: ["mira"], text: "Review Mira's pagination PR", due: W.tue },
      },
    ],
  },
  {
    id: "heading-out",
    source: "circleChat",
    category: "informal",
    day: W.mon,
    time: "18:10",
    lines: [
      { by: "kai", text: "good work on the release today" },
      { by: "noor", text: "imma head out, night all", decoy: true },
    ],
  },
  {
    id: "lunch-back-soon",
    source: "circleChat",
    category: "informal",
    day: W.wed,
    time: "12:30",
    lines: [
      { by: "ada", text: "the build is green again" },
      { by: "theo", text: "gonna grab lunch, back in 20", decoy: true },
    ],
  },
  {
    id: "launch-party-rsvp",
    source: "dm",
    category: "informal",
    day: W.fri,
    time: "10:00",
    lines: [
      { by: "ada", text: "are you coming to the launch party?" },
      { by: "kai", text: "ill try to make it but no promises", decoy: true },
    ],
  },
  {
    id: "new-logo-thoughts",
    source: "dm",
    category: "informal",
    day: W.thu,
    time: "09:15",
    lines: [
      { by: "mira", text: "thoughts on the new logo?" },
      { by: "theo", text: "ill be honest, it's growing on me" },
    ],
  },
  {
    id: "dashboard-filters",
    source: "circleChat",
    category: "informal",
    day: W.fri,
    time: "14:40",
    lines: [
      { by: "juno", text: "the new dashboard ships on monday" },
      { by: "noor", text: "you're going to love the filters" },
    ],
  },
  {
    id: "roadmap-tonight",
    source: "dm",
    category: "informal",
    day: W.mon,
    time: "20:05",
    lines: [
      { by: "kai", text: "will you send the roadmap tonight?" },
      { by: "ada", text: "not sure yet, depends on the review" },
    ],
  },
];
