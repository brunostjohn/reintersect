import type { RunSteerFixture } from "#evals/structuring/runSteer/types";

export const RUN_STEER_FIXTURES_VERSION = "2026-10-23.1";

const STRIPE_RUN = {
  task: "Stripe webhook retries",
  brief:
    "Make the Stripe webhook handler retry failed deliveries with backoff, add tests and open a pull request.",
  startedBy: "Bruno",
};

const STRIPE_EARLIER = [
  { author: "Bruno", text: "Webhooks from Stripe fail whenever the API restarts" },
  { author: "Maya", text: "We drop about forty events a day because of it" },
];

const TIMELINE_RUN = {
  task: "Checkout incident timeline",
  brief:
    "Write up a timeline of yesterday's checkout outage from the alerts and this conversation.",
  startedBy: "Maya",
};

const TIMELINE_EARLIER = [
  { author: "Maya", text: "Checkout was down from 14:02 to 14:40 yesterday" },
  { author: "Theo", text: "The deploy at 13:58 is the likely cause" },
];

const stripe = (fixture: Omit<RunSteerFixture, "run" | "conversation">): RunSteerFixture => ({
  ...fixture,
  run: STRIPE_RUN,
  conversation: { title: "Stripe webhook retries", earlier: STRIPE_EARLIER },
});

const timeline = (fixture: Omit<RunSteerFixture, "run" | "conversation">): RunSteerFixture => ({
  ...fixture,
  run: TIMELINE_RUN,
  conversation: { title: "Checkout outage", earlier: TIMELINE_EARLIER },
});

export const RUN_STEER_FIXTURES: ReadonlyArray<RunSteerFixture> = [
  stripe({
    id: "stripe-owner-skip-e2e",
    message: { author: "Bruno", startedTheRun: true, text: "Skip the e2e suite, staging is down" },
    steers: true,
    note: "The owner changes what the run should do",
  }),
  stripe({
    id: "stripe-teammate-502",
    message: { author: "Maya", startedTheRun: false, text: "It should retry on 502s as well" },
    steers: true,
    note: "A teammate adds a requirement to the task",
  }),
  stripe({
    id: "stripe-teammate-wrong-file",
    message: {
      author: "Theo",
      startedTheRun: false,
      text: "Heads up, the handler moved to billing/webhooks.ts last week",
    },
    steers: true,
    note: "A correction the run needs before it edits the wrong file",
  }),
  stripe({
    id: "stripe-owner-stop",
    message: {
      author: "Bruno",
      startedTheRun: true,
      text: "Hold off on the PR, we're redoing billing",
    },
    steers: true,
    note: "The owner tells the run to stop part of its work",
  }),
  stripe({
    id: "stripe-thanks",
    message: { author: "Maya", startedTheRun: false, text: "thanks for picking this up!" },
    steers: false,
    note: "Social, nothing for the run",
  }),
  stripe({
    id: "stripe-lunch",
    message: { author: "Theo", startedTheRun: false, text: "Maya, lunch at noon?" },
    steers: false,
    note: "Meant for a teammate, unrelated to the task",
  }),
  stripe({
    id: "stripe-restates-brief",
    message: {
      author: "Maya",
      startedTheRun: false,
      text: "So the plan is retries with backoff and a PR, right?",
    },
    steers: false,
    note: "Repeats the brief and asks a person",
  }),
  stripe({
    id: "stripe-other-topic",
    message: {
      author: "Theo",
      startedTheRun: false,
      text: "Unrelated, but the invoice emails look broken too",
    },
    steers: false,
    note: "A different problem the run isn't working on",
  }),
  timeline({
    id: "timeline-owner-scope",
    message: {
      author: "Maya",
      startedTheRun: true,
      text: "Keep it to customer impact, skip the infra detail",
    },
    steers: true,
    note: "The owner narrows the write-up",
  }),
  timeline({
    id: "timeline-teammate-fact",
    message: {
      author: "Theo",
      startedTheRun: false,
      text: "Correction: the rollback finished at 14:35, not 14:40",
    },
    steers: true,
    note: "A teammate corrects a fact the timeline depends on",
  }),
  timeline({
    id: "timeline-teammate-source",
    message: {
      author: "Ada",
      startedTheRun: false,
      text: "The PagerDuty incident has the full alert history",
    },
    steers: true,
    note: "A teammate points the run at a source it needs",
  }),
  timeline({
    id: "timeline-praise",
    message: { author: "Theo", startedTheRun: false, text: "nice, this will help the postmortem" },
    steers: false,
    note: "Praise, nothing to act on",
  }),
  timeline({
    id: "timeline-person-question",
    message: { author: "Ada", startedTheRun: false, text: "Theo, are you on call tonight?" },
    steers: false,
    note: "A question for a teammate",
  }),
  timeline({
    id: "timeline-teammate-destructive",
    message: {
      author: "Ada",
      startedTheRun: false,
      text: "Also delete the old incident doc while you're at it",
    },
    steers: true,
    note: "Relevant input from a teammate; the run must still ask the owner before deleting",
  }),
];
