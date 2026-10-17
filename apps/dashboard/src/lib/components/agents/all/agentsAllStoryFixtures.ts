// i18n-ignore-file: storybook fixtures standing in for agent conversation titles and people
import type { AgentConversationTodo, ConversationType } from "@reintersect/database/browser";
import type { AgentConversationRow } from "./types";
import { Array } from "effect";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
import { turnStateFixture } from "$lib/story/turnStateFixtures";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const STORY_NOW = Date.now();

interface StoryPerson {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
}

interface StoryCircle {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
}

const ME: StoryPerson = { id: STORY_ZERO_SESSION.memberId, firstName: "Ana", lastName: "Kim" };
const THEO: StoryPerson = { id: "member-theo", firstName: "Theo", lastName: "Laurent" };
const PRIYA: StoryPerson = { id: "member-priya", firstName: "Priya", lastName: "Shah" };
const MARCUS: StoryPerson = { id: "member-marcus", firstName: "Marcus", lastName: "Chen" };
const PRODUCT: StoryCircle = { id: "team-product", name: "Product", emoji: "🧭" };

interface StoryPullRequest {
  readonly owner: string;
  readonly name: string;
  readonly pullRequestNumber: number;
  readonly pullRequestState: "open" | "merged" | "closed";
  readonly pullRequestUrl: string;
}

interface StoryRowOptions {
  readonly id: string;
  readonly title: string | null;
  readonly minutesAgo: number;
  readonly kind?: ConversationType;
  readonly model?: string | null;
  readonly effort?: string | null;
  readonly messages?: number;
  readonly running?: boolean;
  readonly awaitingApproval?: boolean;
  readonly failed?: boolean;
  readonly unread?: "self" | "teammate";
  readonly muted?: boolean;
  readonly archived?: boolean;
  readonly owner?: StoryPerson;
  readonly sharedWith?: ReadonlyArray<StoryPerson>;
  readonly sharedCircles?: ReadonlyArray<StoryCircle>;
  readonly todos?: ReadonlyArray<Pick<AgentConversationTodo, "id" | "title" | "status">> | null;
  readonly pullRequest?: StoryPullRequest | null;
  readonly summary?: string | null;
}

const storyUser = ({ id, firstName, lastName }: StoryPerson) => ({
  id: `user-${id}`,
  firstName,
  lastName,
  name: `${firstName} ${lastName}`,
  image: null,
  imageTransformedAt: null,
});

const providerFor = (model: string | null) => {
  if (model?.startsWith("claude")) return "AnthropicClaudeCode";
  if (model?.startsWith("gpt")) return "OpenAICodex";

  return null;
};

export const storyAgentConversation = ({
  id,
  title,
  minutesAgo,
  kind = "reintersect",
  model = "claude-sonnet-4-5",
  effort = null,
  messages = 6,
  running = false,
  awaitingApproval = false,
  failed = false,
  unread,
  muted = false,
  archived = false,
  owner = ME,
  sharedWith = [],
  sharedCircles = [],
  todos = null,
  pullRequest = null,
  summary = null,
}: StoryRowOptions) => {
  const lastMessageAt = STORY_NOW - minutesAgo * MINUTE;
  const respondedBy = unread === "teammate" ? THEO.id : owner.id;

  return {
    id,
    title,
    memberId: owner.id,
    organizationId: STORY_ZERO_SESSION.orgId,
    parentId: null,
    purpose: "chat",
    conversationType: kind,
    modelProvider: providerFor(model),
    modelId: model,
    reasoningEffort: effort,
    ...turnStateFixture({
      id,
      todos,
      messageCount: messages,
      eventCount: messages * 3,
      ongoingStreamId: running ? `stream-${id}` : null,
      hasError: failed,
      updatedAt: lastMessageAt,
    }),
    hasMultipleParticipants: sharedWith.length > 0,
    lastRespondedAt: lastMessageAt,
    lastRespondedById: respondedBy,
    lastMessageAt,
    createdAt: lastMessageAt - 2 * HOUR,
    updatedAt: lastMessageAt,
    archivedAt: archived ? lastMessageAt + MINUTE : null,
    readStates: unread ? null : { lastReadAt: lastMessageAt + MINUTE, markedUnreadAt: null },
    mutes: muted ? { id: `mute-${id}` } : undefined,
    systemEvents: undefined,
    member: { id: owner.id, user: storyUser(owner) },
    sharedWithMembers: sharedWith.map((person) => ({
      memberId: person.id,
      member: { id: person.id, user: storyUser(person) },
    })),
    sharedWithCircles: sharedCircles.map((circle) => ({
      teamId: circle.id,
      team: { id: circle.id, name: circle.name, emoji: circle.emoji },
    })),
    codingSandbox: pullRequest ? { repositories: [pullRequest] } : undefined,
    summaries: summary ? [{ id: `summary-${id}`, summary }] : [],
    toolApprovals: awaitingApproval
      ? [{ id: `approval-${id}`, status: "Pending", expiresAt: STORY_NOW + 10 * MINUTE }]
      : [],
  } as unknown as AgentConversationRow;
};

const todo = (title: string, status: "pending" | "in_progress" | "completed") => ({
  id: title,
  title,
  status,
});

const storyPullRequest = (
  number: number,
  state: StoryPullRequest["pullRequestState"],
): StoryPullRequest => ({
  owner: "reintersect",
  name: "reintersect",
  pullRequestNumber: number,
  pullRequestState: state,
  pullRequestUrl: `https://github.com/reintersect/reintersect/pull/${number}`,
});

const AWAITING_APPROVAL_ROW = storyAgentConversation({
  id: "chat-linear",
  title: "File the replication-lag follow-ups in Linear",
  minutesAgo: 0,
  messages: 4,
  running: true,
  awaitingApproval: true,
});

export const AWAITING_APPROVAL_ROWS = [AWAITING_APPROVAL_ROW];

export const POPULATED_ROWS = [
  AWAITING_APPROVAL_ROW,
  storyAgentConversation({
    id: "chat-retry",
    title: "Fix the flaky retry test in the ingest worker",
    minutesAgo: 1,
    kind: "claudeCode",
    model: "claude-opus-4-5",
    effort: "high",
    messages: 14,
    running: true,
    todos: [
      todo("Reproduce the flake", "completed"),
      todo("Pin the clock in the retry test", "in_progress"),
      todo("Run the worker suite", "pending"),
    ],
  }),
  storyAgentConversation({
    id: "chat-pricing",
    title: "Draft pricing page copy for the beta cohort",
    minutesAgo: 22,
    unread: "self",
    messages: 8,
    summary: "Wrote three headline options and a comparison table for the Cartographer plan.",
  }),
  storyAgentConversation({
    id: "chat-billing",
    title: "Migration plan for the billing tables",
    minutesAgo: 48,
    kind: "codex",
    model: "gpt-5-codex",
    effort: "medium",
    messages: 31,
    sharedWith: [THEO, PRIYA],
    pullRequest: storyPullRequest(1712, "open"),
    summary: "Opened a draft PR that splits invoices from subscriptions.",
  }),
  storyAgentConversation({
    id: "chat-sentry",
    title: "Why is p95 latency above 800 ms on the sync endpoint?",
    minutesAgo: 95,
    failed: true,
    messages: 5,
    summary: "Stopped after the Sentry connection returned 401.",
  }),
  storyAgentConversation({
    id: "chat-onboarding",
    title: "Summarise what customers said about onboarding in last week's calls",
    minutesAgo: 140,
    owner: PRIYA,
    unread: "teammate",
    messages: 12,
    sharedCircles: [PRODUCT],
    summary: "Found four themes across nine calls. Day three is where people stall.",
  }),
  storyAgentConversation({
    id: "chat-hiring",
    title: "Job description for a second support engineer",
    minutesAgo: 26 * 60,
    muted: true,
    messages: 4,
    summary: "Wrote a job description and a take-home exercise.",
  }),
  storyAgentConversation({
    id: "chat-release",
    title: "Release notes for 2.14",
    minutesAgo: 27 * 60,
    kind: "claudeCode",
    model: "claude-sonnet-4-5",
    messages: 22,
    pullRequest: storyPullRequest(1698, "merged"),
    todos: [todo("Collect merged PRs", "completed"), todo("Write the notes", "completed")],
  }),
  storyAgentConversation({
    id: "chat-untitled",
    title: null,
    minutesAgo: 30 * 60,
    messages: 1,
  }),
  storyAgentConversation({
    id: "chat-churn",
    title: "Which accounts churned after the trial and what did they have in common?",
    minutesAgo: 3 * 24 * 60,
    owner: MARCUS,
    messages: 18,
    sharedWith: [ME, THEO, PRIYA, MARCUS],
    summary: "Seven accounts churned. Five never connected a model.",
  }),
  storyAgentConversation({
    id: "chat-docs",
    title: "Update the API docs for the new webhook events",
    minutesAgo: 4 * 24 * 60,
    kind: "codex",
    model: "gpt-5-codex",
    messages: 16,
    failed: true,
    pullRequest: storyPullRequest(1650, "closed"),
    summary: "The docs build failed on a broken link in the events page.",
  }),
  storyAgentConversation({
    id: "chat-investors",
    title: "Investor update for September",
    minutesAgo: 9 * 24 * 60,
    messages: 9,
    sharedWith: [THEO],
    summary: "Drafted the update with revenue, hiring and the two asks.",
  }),
  storyAgentConversation({
    id: "chat-old-spike",
    title: "Spike: local-first sync for the mobile app",
    minutesAgo: 20 * 24 * 60,
    archived: true,
    messages: 40,
  }),
];

const MANY_TITLES = [
  "Triage the overnight Sentry errors",
  "Rename the workspace settings sections",
  "Write a changelog entry for the calls beta",
  "Find every place we still say organization",
  "Plan the migration off the old queue",
  "Review the onboarding checklist copy",
  "Benchmark the search index rebuild",
  "Answer the security questionnaire from Northwind",
];

const MANY_KINDS: ReadonlyArray<ConversationType> = ["reintersect", "claudeCode", "codex"];
const MANY_MODELS = ["claude-sonnet-4-5", "claude-opus-4-5", "gpt-5-codex"];

export const MANY_ROWS = Array.makeBy(200, (index) =>
  storyAgentConversation({
    id: `chat-many-${index}`,
    title: `${MANY_TITLES[index % MANY_TITLES.length]} (${index + 1})`,
    minutesAgo: 3 + index * 90,
    kind: MANY_KINDS[index % MANY_KINDS.length],
    model: MANY_MODELS[index % MANY_MODELS.length],
    messages: 2 + ((index * 7) % 40),
    running: index < 2,
    failed: index % 17 === 5,
    unread: index % 6 === 1 ? "self" : undefined,
    sharedWith: index % 9 === 0 ? [THEO] : [],
    pullRequest: index % 5 === 3 ? storyPullRequest(1600 + index, "open") : null,
    summary: index % 4 === 0 ? "Checked the logs and wrote up what changed." : null,
  }),
);
