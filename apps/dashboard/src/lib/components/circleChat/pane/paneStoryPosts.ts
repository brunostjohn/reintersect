// i18n-ignore-file: storybook fixtures
import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import type { StoryCard } from "./paneStoryFixtures";
import { connectorResourceRefDetails } from "@reintersect/effect/schema";
import { postCounts } from "@reintersect/zero/helpers";
import { Array } from "effect";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { runStoryView } from "$lib/components/teams/postView/agentReplyBlocks/runStoryFixtures";
import {
  PLAYGROUND_TEAM_ID,
  PLAYGROUND_TEAM_SLUG,
  reactionRow,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { postCountsFixture } from "$lib/story/turnStateFixtures";
import { personIn } from "./paneStoryFixtures";
import { BACKEND } from "./paneStorySpecs";

interface StoryResource {
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly url: string;
  readonly title: string;
  readonly state?: string;
  readonly stateType?: string;
  readonly stateColor?: string;
}

export type StoryDecisionRun = "extracting" | "failed";

export interface StoryPostOptions {
  readonly card: StoryCard;
  readonly resources?: number;
  readonly decisionLoading?: boolean;
  readonly decisionRun?: StoryDecisionRun;
  readonly reactions?: boolean;
}

const LINKED_AT = Date.UTC(2026, 9, 8, 9);

const STORY_RESOURCES: ReadonlyArray<StoryResource> = [
  {
    provider: "Github",
    externalRef: "github:pr:reintersect/backend#2214",
    url: "https://github.com/reintersect/backend/pull/2214",
    title: "Retry webhook deliveries with exponential backoff",
    state: "open",
  },
  {
    provider: "Linear",
    externalRef: "linear:issue:BE-311",
    url: "https://linear.app/reintersect/issue/BE-311",
    title: "Dead-letter failed webhooks with a replay button",
    state: "In Progress",
    stateType: "started",
    stateColor: "#f2c94c",
  },
  {
    provider: "Granola",
    externalRef: "granola:meeting:not_4kQe82LmTwzB1p:2026-10-07",
    url: "https://notes.granola.ai/d/1f0e9a52-7c34-4d1b-9a0e-58f2d6c3b7aa",
    title: "Fieldwork escalation call",
  },
  {
    provider: "Web",
    externalRef: "web:https://docs.stripe.com/webhooks",
    url: "https://docs.stripe.com/webhooks",
    title: "Receive Stripe events in your webhook endpoint",
  },
  {
    provider: "Github",
    externalRef: "github:pr:reintersect/backend#2187",
    url: "https://github.com/reintersect/backend/pull/2187",
    title: "Log webhook timeouts with the receiver's status code",
    state: "merged",
  },
  {
    provider: "Linear",
    externalRef: "linear:project:5c1d9e2b7a40",
    url: "https://linear.app/reintersect/project/webhooks-v2-5c1d9e2b7a40",
    title: "Webhooks v2",
    state: "In Progress",
  },
];

const resourceRow = (postId: string, resource: StoryResource, index: number) => ({
  id: `pane-story-resource-${index}`,
  organizationId: "organization-story",
  postId,
  provider: resource.provider,
  externalRef: resource.externalRef,
  boundBy: "post",
  nodeTitle: null,
  score: null,
  reason: null,
  dismissedAt: null,
  dismissedById: null,
  createdAt: LINKED_AT + index,
  updatedAt: LINKED_AT + index,
  resource: {
    id: `pane-story-connector-resource-${index}`,
    organizationId: "organization-story",
    provider: resource.provider,
    externalRef: resource.externalRef,
    url: resource.url,
    title: resource.title,
    description: "",
    state: resource.state ?? null,
    authorLogin: null,
    authorName: null,
    authorAvatarUrl: null,
    externalCreatedAt: null,
    externalUpdatedAt: null,
    details: {
      ...connectorResourceRefDetails(resource),
      folderIds: [],
      stateType: resource.stateType,
      stateColor: resource.stateColor,
    },
    syncedAt: LINKED_AT + index,
    resolveAttemptedAt: null,
    resolveAttempts: 0,
    goneAt: null,
    webPageId: null,
    createdAt: LINKED_AT + index,
    updatedAt: LINKED_AT + index,
  },
});

const openingReactions = () => [
  reactionRow({ id: "pane-story-reaction-0", emoji: "👀", person: personIn(BACKEND, "theo") }),
  reactionRow({ id: "pane-story-reaction-1", emoji: "👀", person: personIn(BACKEND, "mira") }),
  reactionRow({ id: "pane-story-reaction-2", emoji: "🙏", person: personIn(BACKEND, "ada") }),
];

const decisionRunRow = (status: StoryDecisionRun) => {
  const now = Date.now();
  const requester = personIn(BACKEND, "theo");

  return {
    id: "pane-story-decision-run",
    status,
    failureCode: status === "failed" ? "extraction-failed" : null,
    resolutionNote: null,
    createdAt: now - 40_000,
    updatedAt: now,
    requestedByMember: {
      id: `member-${requester.id}`,
      user: { id: `user-${requester.id}`, name: requester.name, image: null },
    },
  };
};

export const storyPost = ({
  card,
  resources = 0,
  decisionLoading = false,
  decisionRun,
  reactions = false,
}: StoryPostOptions) => {
  const decisionId = card.post.currentDecision?.id ?? null;
  const run = decisionRun === undefined ? undefined : decisionRunRow(decisionRun);

  return {
    id: card.id,
    teamId: PLAYGROUND_TEAM_ID,
    team: { id: PLAYGROUND_TEAM_ID, slug: PLAYGROUND_TEAM_SLUG, name: "Backend", emoji: "🛠️" },
    title: plainTextDoc(card.titleText),
    content: card.post.content,
    fromChat: card.post.fromChat,
    authorId: card.post.authorId,
    author: card.post.author,
    appStreamId: null,
    promotedAt: null,
    ...postCountsFixture({ id: card.id, commentCount: postCounts(card.post).commentCount }),
    createdAt: card.post.createdAt,
    updatedAt: card.post.updatedAt,
    currentDecisionId: decisionId,
    currentDecision: decisionId === null || decisionLoading ? undefined : { id: decisionId },
    latestDecisionRunId: run?.id ?? null,
    latestDecisionRun: run,
    reactions: reactions ? openingReactions() : [],
    subscribers: undefined,
    publicLinks: [],
    resources: Array.map(Array.take(STORY_RESOURCES, resources), (resource, index) =>
      resourceRow(card.id, resource, index),
    ),
    mentions: [],
    mentionedIn: [],
    calls: [],
    memberAgentConversations: [],
  };
};

export const storyQueuedRun = (postId: string) => {
  const run = runStoryView({ state: "queued", now: Date.now() }).current;

  return run === undefined
    ? []
    : [
        {
          ...run,
          initiatedFromPostId: postId,
          initiatedFromPost: { id: postId, teamId: PLAYGROUND_TEAM_ID },
        },
      ];
};

export const STORY_MODEL_PROVIDERS = [
  {
    id: "pane-story-provider",
    provider: "AnthropicClaudeCode",
    accountEmail: "kai@fieldwork.dev",
    createdAt: LINKED_AT,
    refreshFailedAt: null,
  },
];

export const storyReadOnlyConnection = {
  id: "pane-story-peer",
  kind: "reintersect",
  role: "peer",
  status: "disconnected",
  displayName: "Fieldwork",
  avatarUrl: null,
  organizationId: "organization-fieldwork",
  statusReason: null,
  disconnectedAt: LINKED_AT,
  updatedAt: LINKED_AT,
  connection: { peers: [] },
};
