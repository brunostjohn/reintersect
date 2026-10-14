// i18n-ignore-file: story fixtures standing in for messages Reintersect writes on its own
import type {
  ChatMessageRow,
  ConversationLabel,
  LinkedRecord,
  ProactiveCase,
  RelatedConversation,
  RunCard,
} from "$lib/components/circleChat/types";
import { Array } from "effect";
import { at, message, STORY_PEOPLE } from "$lib/components/circleChat/chat/chatStoryFixtures";
import { LABELS } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { chatAuthor } from "$lib/components/circleChat/rowLabels";
import { RUN_STORY_ID } from "$lib/components/teams/postView/agentReplyBlocks/runStoryFixtures";
import { actorRow } from "$lib/story/chatPlayground/chatRowFixtures";
import { MACHINE_STORY_VIEWER, STORY_PERSON } from "./machineStoryFixtures";

export type ProactiveStoryState = "open" | "dismissed" | "helpful";

export type ProactiveScenario = ProactiveCase | "all" | "unresolved";

export const REINTERSECT = chatAuthor({
  actor: actorRow(STORY_PERSON.reintersect),
  fallbackId: "actor-reintersect",
  viewerId: MACHINE_STORY_VIEWER,
});

interface ProactiveOptions {
  readonly id: string;
  readonly case: ProactiveCase;
  readonly text: string;
  readonly minutes: number;
  readonly conversation?: ConversationLabel;
  readonly decision?: LinkedRecord;
  readonly related?: RelatedConversation;
  readonly citations?: ReadonlyArray<string>;
}

const proactiveRow = (options: ProactiveOptions): ChatMessageRow => ({
  ...message({
    id: options.id,
    author: REINTERSECT,
    minutes: options.minutes,
    text: [options.text],
    conversation: options.conversation,
  }),
  proactive: {
    id: `proactive-${options.id}`,
    case: options.case,
    citationMessageIds: options.citations ?? [],
    decision: options.decision ?? null,
    related: options.related ?? null,
    dismissed: false,
    feedback: null,
  },
});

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
  unresolved: UNRESOLVED,
};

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
  Array.map(
    scenario === "all" ? [...ANSWERABLE, ...SAME_TOPIC, ...REOPENS, ...STUCK] : SCENARIOS[scenario],
    (row) => withState(row, state),
  );

export const ANNOTATION_SHAPE_ROWS: ReadonlyArray<ChatMessageRow> = [
  ...AGENT_REPLY,
  ...ANSWERABLE,
  ...SAME_TOPIC,
  ...REOPENS,
  ...STUCK,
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
