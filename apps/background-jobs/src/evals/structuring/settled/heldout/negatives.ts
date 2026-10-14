import type { HeldoutCase } from "#evals/structuring/settled/heldout/types";

const FINISHED_WORK: ReadonlyArray<HeldoutCase> = [
  {
    id: "reports-empty-state",
    kind: "finishedWork",
    title: "Empty state copy for the reports page",
    candidate: true,
    evidence: [],
    lines: [
      {
        by: "wren",
        text: "rewrote the empty state copy for the reports page, it's in the doc now",
      },
      { by: "oskar", text: "perfect", replyTo: 0 },
    ],
  },
  {
    id: "settings-icon-set",
    kind: "finishedWork",
    title: "Settings sidebar icons",
    candidate: true,
    evidence: [],
    lines: [
      { by: "pilar", text: "new icon set for the settings sidebar is up on the design board" },
      { by: "tariq", text: "love it" },
      { by: "niamh", text: "🙌" },
    ],
  },
  {
    id: "tour-subtitles",
    kind: "finishedWork",
    title: "Product tour subtitles",
    candidate: true,
    evidence: [],
    lines: [
      {
        by: "kenji",
        text: "the subtitles for the product tour video are timed to the new voiceover",
      },
      { by: "marisol", text: "nice, looks great" },
    ],
  },
  {
    id: "billing-german",
    kind: "finishedWork",
    title: "German strings for billing",
    candidate: true,
    evidence: [],
    lines: [
      { by: "ivo", text: "translated the billing screens into German myself over the break" },
      { by: "saoirse", text: "👍", replyTo: 0 },
    ],
  },
  {
    id: "churn-chart-tiers",
    kind: "finishedWork",
    title: "Churn chart by plan tier",
    candidate: true,
    evidence: [],
    lines: [
      { by: "farid", text: "the churn chart on the metrics dashboard now splits by plan tier" },
      { by: "greer", text: "exactly what I wanted, thank you" },
    ],
  },
];

const STATUS_FACTS: ReadonlyArray<HeldoutCase> = [
  {
    id: "nightly-backup-length",
    kind: "statusFact",
    title: "Nightly backup duration",
    candidate: true,
    evidence: [],
    lines: [
      { by: "hallie", text: "the nightly backup takes about 40 minutes on the current replica" },
      { by: "lorcan", text: "👍" },
    ],
  },
  {
    id: "support-queue-size",
    kind: "statusFact",
    title: "Support queue this morning",
    candidate: true,
    evidence: [],
    lines: [
      { by: "uma", text: "support queue is down to 12 open tickets this morning" },
      { by: "zeno", text: "sounds good", replyTo: 0 },
    ],
  },
  {
    id: "ios-build-minutes",
    kind: "statusFact",
    title: "iOS build time on the new runners",
    candidate: true,
    evidence: [],
    lines: [
      { by: "anouk", text: "the iOS build is taking 18 minutes on the new runners" },
      { by: "brigid", text: "fair" },
    ],
  },
  {
    id: "meetup-registrations",
    kind: "statusFact",
    title: "Community meetup registrations",
    candidate: true,
    evidence: [],
    lines: [
      { by: "cosimo", text: "we have 240 registrations for the community meetup so far" },
      { by: "delphine", text: "✅" },
    ],
  },
  {
    id: "lisbon-invoices",
    kind: "statusFact",
    title: "Lisbon office invoices for March",
    candidate: true,
    evidence: [],
    lines: [
      { by: "emrys", text: "march invoices for the Lisbon office total 14 and none are overdue" },
      { by: "wren", text: "perfect, thanks" },
    ],
  },
];

const OPINIONS: ReadonlyArray<HeldoutCase> = [
  {
    id: "mascot-tone",
    kind: "opinion",
    title: "Mascot tone for enterprise buyers",
    candidate: true,
    evidence: [],
    lines: [
      {
        by: "oskar",
        text: "honestly the new mascot feels a bit too playful for enterprise buyers",
      },
      { by: "pilar", text: "agree" },
    ],
  },
  {
    id: "docs-sidebar-scan",
    kind: "opinion",
    title: "Docs sidebar length",
    candidate: true,
    evidence: [],
    lines: [
      { by: "tariq", text: "I think the docs sidebar has gotten hard to scan" },
      { by: "niamh", text: "totally" },
    ],
  },
  {
    id: "palette-teal",
    kind: "opinion",
    title: "Teal in the new palette",
    candidate: true,
    evidence: [],
    lines: [
      { by: "kenji", text: "the teal in the new palette reads as a warning color to me" },
      { by: "marisol", text: "same" },
    ],
  },
  {
    id: "podcast-best-episode",
    kind: "opinion",
    title: "Last podcast episode",
    candidate: true,
    evidence: [],
    lines: [
      { by: "ivo", text: "our last podcast episode was the best one we've recorded" },
      { by: "saoirse", text: "yes, by a mile" },
    ],
  },
];

const PASSING_POINTS: ReadonlyArray<HeldoutCase> = [
  {
    id: "planning-agenda",
    kind: "passingPoint",
    title: "Planning meetings running over",
    candidate: true,
    evidence: [],
    lines: [
      { by: "farid", text: "planning meetings always run over when there's no agenda" },
      { by: "greer", text: "fair" },
    ],
  },
  {
    id: "sydney-hours",
    kind: "passingPoint",
    title: "Working hours with Sydney",
    candidate: true,
    evidence: [],
    lines: [
      {
        by: "hallie",
        text: "half the team is in Sydney now, so late afternoon here is early morning there",
      },
      { by: "lorcan", text: "true" },
    ],
  },
  {
    id: "weekly-actives-noise",
    kind: "passingPoint",
    title: "Weekly actives in short weeks",
    candidate: true,
    evidence: [],
    lines: [
      { by: "uma", text: "weekly actives are a noisy number in short weeks" },
      { by: "zeno", text: "makes sense" },
    ],
  },
];

const ANSWERED_QUESTIONS: ReadonlyArray<HeldoutCase> = [
  {
    id: "font-licence-scope",
    kind: "answeredQuestion",
    title: "Font licence for the mobile apps",
    candidate: true,
    evidence: [],
    lines: [
      { by: "anouk", text: "does our font licence cover the mobile apps too?" },
      { by: "brigid", text: "it covers web and mobile, but not embedding in PDFs" },
      { by: "anouk", text: "great, makes sense" },
    ],
  },
  {
    id: "laptop-vendor",
    kind: "answeredQuestion",
    title: "Vendor for the laptop refresh",
    candidate: true,
    evidence: [],
    lines: [
      { by: "cosimo", text: "which vendor did we use for the last laptop refresh?" },
      { by: "delphine", text: "Northline, and they handled the asset tags too" },
      { by: "cosimo", text: "perfect" },
    ],
  },
  {
    id: "enterprise-response-time",
    kind: "answeredQuestion",
    title: "Response time in the enterprise SLA",
    candidate: true,
    evidence: [],
    lines: [
      { by: "emrys", text: "what's the response time in the enterprise SLA?" },
      { by: "wren", text: "four business hours for priority one tickets" },
      { by: "emrys", text: "👍" },
    ],
  },
];

const BEFORE_BACKING: ReadonlyArray<HeldoutCase> = [
  {
    id: "crit-thursdays",
    kind: "beforeBacking",
    title: "Design crit on Thursday afternoons",
    candidate: false,
    evidence: [],
    lines: [
      { by: "oskar", text: "let's move design crit to thursday afternoons" },
      { by: "oskar", text: "yeah that works better for me anyway" },
      { by: "pilar", text: "which room would we use?" },
    ],
  },
  {
    id: "changelog-cadence",
    kind: "beforeBacking",
    title: "Changelog every other Friday",
    candidate: false,
    evidence: [],
    lines: [
      { by: "tariq", text: "how about we move the changelog to every other friday" },
      { by: "tariq", text: "sounds good to me, I'll draft the first one" },
      { by: "niamh", text: "when would the first one go out?" },
    ],
  },
];

const AGREED_THEN_PUSHBACK: ReadonlyArray<HeldoutCase> = [
  {
    id: "bug-bash-date",
    kind: "agreedThenPushback",
    title: "Bug bash on the 21st",
    candidate: false,
    evidence: [],
    lines: [
      { by: "kenji", text: "let's run the bug bash on the 21st" },
      { by: "marisol", text: "sounds good" },
      { by: "ivo", text: "I don't think the 21st works, half of QA is on leave that week" },
    ],
  },
  {
    id: "widget-sizes",
    kind: "agreedThenPushback",
    title: "Which widget size ships first",
    candidate: true,
    evidence: [],
    lines: [
      { by: "saoirse", text: "let's ship the large widget size first and leave small for later" },
      { by: "farid", text: "👍" },
      {
        by: "greer",
        text: "one problem: the large size breaks on the iPad layout we promised Halberd",
      },
    ],
  },
  {
    id: "student-discount",
    kind: "agreedThenPushback",
    title: "Student discount on the pro plan",
    candidate: true,
    evidence: [],
    lines: [
      { by: "hallie", text: "we should give students 50% off the pro plan" },
      { by: "lorcan", text: "fine by me" },
      {
        by: "uma",
        text: "finance flagged that discount codes over 30% need board sign-off first",
      },
    ],
  },
];

export const HELDOUT_NEGATIVES: ReadonlyArray<HeldoutCase> = [
  ...FINISHED_WORK,
  ...STATUS_FACTS,
  ...OPINIONS,
  ...PASSING_POINTS,
  ...ANSWERED_QUESTIONS,
  ...BEFORE_BACKING,
  ...AGREED_THEN_PUSHBACK,
];
