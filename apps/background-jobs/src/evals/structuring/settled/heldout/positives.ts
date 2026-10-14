import type { HeldoutCase } from "#evals/structuring/settled/heldout/types";

const WEAK_AGREEMENT: ReadonlyArray<HeldoutCase> = [
  {
    id: "calendar-sync-tuesday",
    kind: "weakAgreement",
    title: "Calendar sync ship day",
    candidate: true,
    evidence: [0, 1],
    lines: [
      { by: "zeno", text: "let's ship the calendar sync on tuesday" },
      { by: "anouk", text: "👍" },
    ],
  },
  {
    id: "node-upgrade-owner",
    kind: "weakAgreement",
    title: "Node 26 upgrade owner",
    candidate: true,
    evidence: [0, 1],
    lines: [
      { by: "brigid", text: "I'll take the Node 26 upgrade, ok?" },
      { by: "cosimo", text: "perfect", replyTo: 0 },
    ],
  },
  {
    id: "help-center-move",
    kind: "weakAgreement",
    title: "Help center move plan",
    candidate: true,
    evidence: [0, 1],
    lines: [
      {
        by: "delphine",
        text: "plan for the help center move: freeze edits friday, migrate saturday, redirect monday",
      },
      { by: "emrys", text: "fine by me" },
    ],
  },
  {
    id: "spaces-to-rooms",
    kind: "weakAgreement",
    title: "Renaming the Spaces tab",
    candidate: true,
    evidence: [0],
    lines: [
      {
        by: "wren",
        text: "how about we rename the Spaces tab to Rooms",
        reactions: [{ emoji: "👍", by: ["oskar", "pilar"] }],
      },
    ],
  },
  {
    id: "webinar-date",
    kind: "weakAgreement",
    title: "Webinar date",
    candidate: true,
    evidence: [0, 1],
    lines: [
      { by: "tariq", text: "should we hold the webinar on the 9th?" },
      { by: "niamh", text: "yes" },
    ],
  },
  {
    id: "error-sample-rate",
    kind: "weakAgreement",
    title: "Error tracker sample rate for web",
    candidate: true,
    evidence: [0, 1],
    lines: [
      {
        by: "kenji",
        text: "maybe we drop the error tracker sample rate to 20% for the web app",
      },
      { by: "marisol", text: "sgtm" },
    ],
  },
  {
    id: "referral-credits",
    kind: "weakAgreement",
    title: "Referral credits behind a verified email",
    candidate: true,
    evidence: [0, 1],
    lines: [
      { by: "ivo", text: "let's put the referral credits behind a verified email" },
      { by: "saoirse", text: "works for me" },
    ],
  },
  {
    id: "beta-waitlist-cap",
    kind: "weakAgreement",
    title: "Beta waitlist cap",
    candidate: true,
    evidence: [0, 1],
    lines: [
      { by: "farid", text: "I'm going to cap the beta waitlist at 200 so support can keep up" },
      { by: "greer", text: "👍" },
    ],
  },
  {
    id: "quickstart-walkthrough",
    kind: "weakAgreement",
    title: "Quickstart video or written walkthrough",
    candidate: true,
    evidence: [0, 1],
    lines: [
      { by: "hallie", text: "thinking we swap the quickstart video for a written walkthrough" },
      { by: "lorcan", text: "go for it" },
    ],
  },
  {
    id: "pairing-interview",
    kind: "weakAgreement",
    title: "Pairing session in the interview loop",
    candidate: true,
    evidence: [0, 1],
    lines: [
      {
        by: "uma",
        text: "proposal: the interview loop gets a 90 minute pairing session instead of the take-home",
      },
      { by: "zeno", text: "lgtm" },
    ],
  },
];

const STRONG_AGREEMENT: ReadonlyArray<HeldoutCase> = [
  {
    id: "triage-call-time",
    kind: "strongAgreement",
    title: "Bug triage call time",
    candidate: true,
    evidence: [0, 1, 2],
    lines: [
      { by: "anouk", text: "let's move the bug triage call to 10am so Sydney can join" },
      { by: "brigid", text: "agreed, 10am works for everyone here" },
      { by: "cosimo", text: "yes, let's do it" },
    ],
  },
  {
    id: "docs-search-provider",
    kind: "strongAgreement",
    title: "Docs search provider",
    candidate: true,
    evidence: [0, 1],
    lines: [
      { by: "delphine", text: "I propose we switch docs search to Typesense before the relaunch" },
      { by: "emrys", text: "I agree, the Algolia bill doubled last quarter" },
    ],
  },
  {
    id: "badge-pronouns",
    kind: "strongAgreement",
    title: "Pronouns on conference badges",
    candidate: true,
    evidence: [0, 1, 2],
    lines: [
      { by: "wren", text: "we should print the conference badges with pronouns this year" },
      { by: "oskar", text: "absolutely, I'm on board" },
      { by: "pilar", text: "same here, good call" },
    ],
  },
  {
    id: "invoice-logo",
    kind: "strongAgreement",
    title: "Company logo on invoice PDFs",
    candidate: true,
    evidence: [0, 1, 2],
    lines: [
      { by: "tariq", text: "should we add the company logo to invoice PDFs?" },
      { by: "niamh", text: "yes please, customers keep asking for it" },
      { by: "kenji", text: "makes sense, let's do it" },
    ],
  },
  {
    id: "release-code-freeze",
    kind: "strongAgreement",
    title: "Code freeze before 3.0",
    candidate: true,
    evidence: [0, 1],
    lines: [
      { by: "marisol", text: "how about a two week code freeze before the 3.0 release" },
      { by: "ivo", text: "works for me, I'll tell the mobile team" },
    ],
  },
  {
    id: "review-prompt-timing",
    kind: "strongAgreement",
    title: "When to ask for an app review",
    candidate: true,
    evidence: [0, 1],
    lines: [
      {
        by: "saoirse",
        text: "let's ask for an app review after the third successful export, not on first launch",
      },
      { by: "farid", text: "love it, ship it" },
    ],
  },
];

export const HELDOUT_POSITIVES: ReadonlyArray<HeldoutCase> = [
  ...WEAK_AGREEMENT,
  ...STRONG_AGREEMENT,
];
