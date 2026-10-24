// i18n-ignore-file: story fixtures standing in for messages Reintersect writes on its own
import type { ChatMessageRow, ProactiveCase, RunCard } from "$lib/components/circleChat/types";
import { Array } from "effect";
import { at, message, STORY_PEOPLE } from "$lib/components/circleChat/chat/chatStoryFixtures";
import { LABELS } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { RUN_STORY_ID } from "$lib/components/teams/postView/agentReplyBlocks/runStoryFixtures";
import { proactiveRow, REINTERSECT } from "./proactiveNoteFixtures";
import {
  CALL_RECALL_ROWS,
  FOLLOW_UP_ROWS,
  OVERLAP_ROWS,
  STATS_ROWS,
  TRIAGE_ROWS,
  WHO_KNOWS_ROWS,
} from "./proactiveRichStoryFixtures";

export type ProactiveStoryState = "open" | "dismissed" | "helpful";

export type ProactiveScenario = ProactiveCase | "all" | "unresolved" | "stats";

const REOPENS = [
  message({
    id: "kai-annual",
    author: STORY_PEOPLE.KAI,
    minutes: 6,
    conversation: LABELS.agreed,
    text: ["what if we bring the annual toggle back, just for teams?"],
  }),
  proactiveRow({
    id: "reintersect-reopens",
    case: "reopens",
    minutes: 5,
    conversation: LABELS.agreed,
    text: "This reopens last week's decision to drop the annual toggle.",
    decision: {
      id: "decision-annual-toggle",
      kind: "decision",
      title: "Drop the annual toggle on pricing",
      href: "#decision-annual-toggle",
    },
    citations: ["ada-annual"],
  }),
];

const SAME_TOPIC = [
  message({
    id: "mira-hero",
    author: STORY_PEOPLE.MIRA,
    minutes: 12,
    text: ["new hero copy for the pricing page is up on staging"],
  }),
  proactiveRow({
    id: "reintersect-same-topic",
    case: "same_topic",
    minutes: 11,
    text: "Design is reworking the same pricing page hero right now.",
    related: {
      postId: "post-design-hero",
      title: "Pricing page hero",
      circleName: "Design",
      circleEmoji: "🎨",
      href: "#design-pricing-hero",
    },
  }),
];

const ANSWERABLE = [
  message({
    id: "theo-sso",
    author: STORY_PEOPLE.THEO,
    minutes: 9,
    text: ["where did we put the SSO doc for Hexclave?"],
  }),
  proactiveRow({
    id: "reintersect-answerable",
    case: "answerable",
    minutes: 8,
    text: "Mira shared it on Monday: it's in the Hexclave folder under Security.",
    citations: ["mira-sso"],
  }),
];

const STUCK = [
  proactiveRow({
    id: "reintersect-stuck",
    case: "stuck",
    minutes: 3,
    text: "This sounded agreed on Friday and nobody has made it a decision yet.",
    related: {
      postId: "launch-checklist",
      title: "Launch checklist for Tuesday",
      circleName: null,
      circleEmoji: null,
      href: null,
    },
    citations: ["ada-ship"],
  }),
];

const RUN_STEER = [
  message({
    id: "theo-retries",
    author: STORY_PEOPLE.THEO,
    minutes: 2,
    text: ["cap the webhook retry backoff at 30 seconds, a minute is too long for Stripe"],
  }),
  proactiveRow({
    id: "reintersect-run-steer",
    case: "run_steer",
    minutes: 1,
    text: "The run on Stripe webhook retries will take this into account before its next step.",
    citations: ["theo-retries"],
  }),
];

const UNRESOLVED = [
  proactiveRow({
    id: "reintersect-unresolved",
    case: "answerable",
    minutes: 4,
    text: "Kai checked this earlier: invites go to spam until the DKIM record is live.",
    citations: ["kai-deleted"],
  }),
];

const AGENT_REPLY = [
  message({
    id: "theo-refunds",
    author: STORY_PEOPLE.THEO,
    minutes: 15,
    text: ["@Reintersect what's our refund window for annual plans?"],
  }),
  message({
    id: "reintersect-refunds",
    author: REINTERSECT,
    minutes: 14,
    text: ["30 days from the renewal date. Ada set it in the billing policy last month."],
  }),
];

const SCENARIOS: Record<Exclude<ProactiveScenario, "all">, ReadonlyArray<ChatMessageRow>> = {
  reopens: REOPENS,
  same_topic: SAME_TOPIC,
  answerable: ANSWERABLE,
  stuck: STUCK,
  who_knows: WHO_KNOWS_ROWS,
  triage: TRIAGE_ROWS,
  call_recall: CALL_RECALL_ROWS,
  follow_up: FOLLOW_UP_ROWS,
  overlap: OVERLAP_ROWS,
  run_steer: RUN_STEER,
  unresolved: UNRESOLVED,
  stats: STATS_ROWS,
};

const EVERY_CASE = [
  ...ANSWERABLE,
  ...SAME_TOPIC,
  ...REOPENS,
  ...STUCK,
  ...WHO_KNOWS_ROWS,
  ...TRIAGE_ROWS,
  ...CALL_RECALL_ROWS,
  ...FOLLOW_UP_ROWS,
  ...OVERLAP_ROWS,
  ...RUN_STEER,
];

const withState = (row: ChatMessageRow, state: ProactiveStoryState): ChatMessageRow => {
  const { proactive } = row;

  if (proactive === null || state === "open") return row;

  return {
    ...row,
    proactive:
      state === "helpful"
        ? { ...proactive, feedback: "helpful" }
        : { ...proactive, dismissed: true },
  };
};

export const proactiveRows = (scenario: ProactiveScenario, state: ProactiveStoryState) =>
  Array.map(scenario === "all" ? EVERY_CASE : SCENARIOS[scenario], (row) => withState(row, state));

export const ANNOTATION_SHAPE_ROWS: ReadonlyArray<ChatMessageRow> = [
  ...AGENT_REPLY,
  ...ANSWERABLE,
  ...SAME_TOPIC,
  ...REOPENS,
  ...STUCK,
  ...WHO_KNOWS_ROWS,
  ...TRIAGE_ROWS,
];

const RUN_CARD: RunCard = {
  runId: RUN_STORY_ID,
  conversationId: "typing",
  title: "Draft the incident timeline",
  state: "running",
  startedBy: STORY_PEOPLE.THEO,
  startedAt: at(2),
  finishedAt: null,
  latestStep: null,
  pullRequest: null,
  href: "#agent-run",
};

export const RUN_ROWS: ReadonlyArray<ChatMessageRow> = [
  message({
    id: "theo-run",
    author: STORY_PEOPLE.THEO,
    minutes: 3,
    conversation: LABELS.waiting,
    text: ["@Reintersect can you draft the incident timeline from this and file the follow-ups?"],
  }),
  {
    ...message({
      id: "reintersect-run",
      author: REINTERSECT,
      minutes: 2,
      conversation: LABELS.waiting,
      text: ["On it. Drafting the timeline now."],
    }),
    run: RUN_CARD,
  },
];
