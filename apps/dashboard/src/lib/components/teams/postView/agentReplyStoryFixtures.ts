// i18n-ignore-file: story fixture content standing in for circle replies and agent-authored data
import type {
  ExternalReferenceDetails,
  ExternalReferenceTarget,
  LinearReferenceDetails,
} from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { DecisionBlockStoryState } from "$lib/components/teams/postView/agentReplyBlocks/decisionStoryFixtures";
import type { RunStoryState } from "$lib/components/teams/postView/agentReplyBlocks/runStoryFixtures";
import type { ConversationEvent } from "./types";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import {
  documentNode,
  MentionIdSchema,
  makeAgentBlockNode,
  makeMentionNode,
  paragraphNode,
  parseExternalReferenceUrl,
  personMentionNode,
  reintersectMentionNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { COMPLETE } from "$lib/components/agents/storyZero";
import { decisionBlockStoryView } from "$lib/components/teams/postView/agentReplyBlocks/decisionStoryFixtures";
import { runStoryView } from "$lib/components/teams/postView/agentReplyBlocks/runStoryFixtures";
import { postCountsFixture, turnStateFixture } from "$lib/story/turnStateFixtures";
import { DECISION_STORY_IDS } from "$storybook/decisionFixtures.ts";

export const AGENT_REPLY_STORY_TEAM = { id: DECISION_STORY_IDS.teamId, slug: "billing" };

const NOW = Date.now();
const POST_ID = DECISION_STORY_IDS.postId;
const APP_ORIGIN = "https://app.reintersect.com";
const PLAN_POST_ID = "post-billing-migration-plan";
const PRIVATE_POST_ID = "post-eu-freeze-window";
const LINEAR_URL = "https://linear.app/northwind/issue/OPS-42/write-the-billing-rollback-checklist";
const BILLING_CIRCLE = { id: DECISION_STORY_IDS.teamId, name: "Billing", emoji: "🧾" };

export const AGENT_REPLY_STORY_IDS = {
  runRunning: "agentreplystoryrunrunning",
  runFinished: "agentreplystoryrunfinished",
  decisionDrafting: "agentreplystorydecisiondrafting",
  decisionPublished: "agentreplystorydecisionpublished",
  decisionNotEnough: "agentreplystorydecisionnotenough",
} as const;

const RUN_STATES: Record<string, RunStoryState> = {
  [AGENT_REPLY_STORY_IDS.runRunning]: "running",
  [AGENT_REPLY_STORY_IDS.runFinished]: "settled",
};

const DECISION_STATES: Record<string, DecisionBlockStoryState> = {
  [AGENT_REPLY_STORY_IDS.decisionDrafting]: "extracting",
  [AGENT_REPLY_STORY_IDS.decisionPublished]: "published",
  [AGENT_REPLY_STORY_IDS.decisionNotEnough]: "insufficient",
};

const person = (id: string, firstName: string, lastName: string) => ({
  id,
  userId: `user-${id}`,
  user: {
    id: `user-${id}`,
    firstName,
    lastName,
    name: `${firstName} ${lastName}`,
    image: null,
    imageTransformedAt: null,
  },
});

const MAYA = person("member-maya", "Maya", "Okafor");
const THEO = person("member-theo", "Theo", "Lindqvist");
const PRIYA = person("member-priya", "Priya", "Raman");

type StoryPerson = typeof MAYA;

const memberActor = (member: StoryPerson) => ({
  id: member.id,
  kind: "member",
  displayName: member.user.name,
  avatarUrl: null,
  member,
  appStream: null,
});

const AGENT_ACTOR = {
  id: CIRCLE_AGENT_ACTOR_ID,
  kind: "agent",
  displayName: "Reintersect",
  avatarUrl: null,
  member: null,
  appStream: null,
};

interface ReplyOptions {
  minutesAgo: number;
  threadRootId?: string;
  content: JSONContent;
}

interface MemberReplyOptions extends ReplyOptions {
  author: StoryPerson;
}

interface AgentReplyOptions extends ReplyOptions {
  askedBy: StoryPerson;
}

interface ReplyEventOptions extends ReplyOptions {
  author: ReturnType<typeof memberActor> | typeof AGENT_ACTOR;
  triggeredBy: StoryPerson | null;
}

const replyEvent = ({
  minutesAgo,
  threadRootId,
  content,
  author,
  triggeredBy,
}: ReplyEventOptions) => {
  const createdAt = NOW - minutesAgo * 60_000;
  const id = createUlid(createdAt);
  const repliesToId = threadRootId ?? null;

  return {
    id,
    sortPath: repliesToId === null ? id : `${repliesToId}${id}`,
    kind: "reply",
    rootPostId: POST_ID,
    replyId: id,
    parentId: repliesToId,
    decisionId: null,
    agentConversation: null,
    actorMemberId: author.kind === "member" ? author.id : null,
    actorMember: author.member,
    reply: {
      id,
      postId: POST_ID,
      repliesToId,
      authorId: author.id,
      author,
      triggeredByMemberId: triggeredBy?.id ?? null,
      content,
      createdAt,
      updatedAt: createdAt,
      editedAt: null,
      reactions: [],
      subscribers: [],
    },
    sourcePost: null,
    sourceComment: null,
  } as unknown as ConversationEvent;
};

const memberReply = ({ author, ...options }: MemberReplyOptions) =>
  replyEvent({ ...options, author: memberActor(author), triggeredBy: null });

const agentReply = ({ askedBy, ...options }: AgentReplyOptions) =>
  replyEvent({ ...options, author: AGENT_ACTOR, triggeredBy: askedBy });

interface ActivityEventOptions {
  kind: "agentExecutionStarted" | "postResolved";
  minutesAgo: number;
  actor: StoryPerson;
  runId?: string;
}

const activityEvent = ({ kind, minutesAgo, actor, runId }: ActivityEventOptions) => {
  const id = createUlid(NOW - minutesAgo * 60_000);

  return {
    id,
    sortPath: id,
    kind,
    rootPostId: POST_ID,
    replyId: null,
    parentId: null,
    decisionId: kind === "postResolved" ? DECISION_STORY_IDS.decisionId : null,
    agentConversation:
      runId === undefined
        ? null
        : {
            id: runId,
            title: "Draft incident timeline",
            ...turnStateFixture({ id: runId, messageCount: 2 }),
            lastMessageAt: NOW,
          },
    actorMemberId: actor.id,
    actorMember: { user: actor.user },
    reply: null,
    sourcePost: null,
    sourceComment: null,
  } as unknown as ConversationEvent;
};

const bySortPath = (events: ReadonlyArray<ConversationEvent>) =>
  events.toSorted((left, right) => left.sortPath.localeCompare(right.sortPath));

const conversationUrl = (postId: string) =>
  `${APP_ORIGIN}/circles/${AGENT_REPLY_STORY_TEAM.slug}/conversation/${postId}`;

const citation = (postId: string): JSONContent => ({
  type: "externalReference",
  attrs: {
    provider: "reintersect",
    identifier: `post:${postId}`,
    url: conversationUrl(postId),
    title: null,
  },
});

const circleMention = () =>
  makeMentionNode({
    itemType: "circle",
    id: MentionIdSchema.make(BILLING_CIRCLE.id),
    text: BILLING_CIRCLE.name,
    emoji: BILLING_CIRCLE.emoji,
  });

const LINEAR_ATTRS = parseExternalReferenceUrl(LINEAR_URL);

const askReintersect = (text: string, minutesAgo = 3) =>
  memberReply({
    author: MAYA,
    minutesAgo,
    content: documentNode([paragraphNode([reintersectMentionNode(), textNode(` ${text}`)])]),
  });

const answerUnder = (asked: ConversationEvent, content: ReadonlyArray<JSONContent>) =>
  agentReply({
    askedBy: MAYA,
    minutesAgo: 2,
    threadRootId: asked.id,
    content: documentNode(content),
  });

const shortAnswerAsk = askReintersect("what did we settle on for the billing migration?");

export const SHORT_ANSWER_EVENTS = [
  shortAnswerAsk,
  answerUnder(shortAnswerAsk, [
    paragraphNode([
      textNode(
        "You agreed to ship the billing migration behind a flag on Friday. Theo owns the rollback plan ",
      ),
      citation(PLAN_POST_ID),
      textNode(". The open question is the EU freeze window "),
      citation(PRIVATE_POST_ID),
      textNode("."),
    ]),
  ]),
];

const runReply = (runId: string) => {
  const asked = askReintersect("can you draft the incident timeline from this thread?");

  return bySortPath([
    asked,
    answerUnder(asked, [
      textParagraphNode("Starting a run to draft the incident timeline."),
      makeAgentBlockNode({ kind: "run", id: runId }),
    ]),
    activityEvent({ kind: "agentExecutionStarted", minutesAgo: 2, actor: MAYA, runId }),
  ]);
};

export const RUN_RUNNING_EVENTS = runReply(AGENT_REPLY_STORY_IDS.runRunning);

export const RUN_FINISHED_EVENTS = runReply(AGENT_REPLY_STORY_IDS.runFinished);

const decisionReply = (runId: string) => {
  const asked = askReintersect("write up a decision for the rollout.");

  return [asked, answerUnder(asked, [makeAgentBlockNode({ kind: "decision", id: runId })])];
};

export const DECISION_DRAFTING_EVENTS = decisionReply(AGENT_REPLY_STORY_IDS.decisionDrafting);

export const DECISION_PUBLISHED_EVENTS = bySortPath([
  ...decisionReply(AGENT_REPLY_STORY_IDS.decisionPublished),
  activityEvent({ kind: "postResolved", minutesAgo: 1, actor: MAYA }),
]);

export const DECISION_NOT_ENOUGH_EVENTS = decisionReply(AGENT_REPLY_STORY_IDS.decisionNotEnough);

const actionAsk = askReintersect("file the rollback checklist in Linear for Theo.");

export const SMALL_ACTION_EVENTS = [
  actionAsk,
  answerUnder(actionAsk, [
    textParagraphNode("Filed the rollback checklist in Linear and assigned it to Theo."),
    { type: "referenceBlock", attrs: { ...LINEAR_ATTRS, title: LINEAR_ATTRS?.identifier ?? null } },
  ]),
];

export const SMALL_ACTION_FAILED_EVENTS = [
  actionAsk,
  answerUnder(actionAsk, [
    paragraphNode([
      textNode("Couldn't make the change because "),
      personMentionNode(MAYA.id, MAYA.user.name),
      textNode(" hasn't connected Linear."),
    ]),
  ]),
];

const REMEMBERED_FACT = "Billing migrations ship behind a flag and never during the EU freeze.";

const rememberAsk = askReintersect(`remember that ${REMEMBERED_FACT.toLowerCase()}`);

export const REMEMBERED_EVENTS = [
  rememberAsk,
  answerUnder(rememberAsk, [
    paragraphNode([textNode("Remembered for everyone in "), circleMention(), textNode(":")]),
    { type: "blockquote", content: [textParagraphNode(REMEMBERED_FACT)] },
  ]),
];

const FORGOTTEN_FACT = "Theo reviews every billing change before it merges.";

const forgetAsk = askReintersect("forget that Theo reviews every billing change.");

export const FORGOT_EVENTS = [
  forgetAsk,
  answerUnder(forgetAsk, [
    paragraphNode([textNode("Forgot this for everyone in "), circleMention(), textNode(":")]),
    { type: "blockquote", content: [textParagraphNode(FORGOTTEN_FACT)] },
  ]),
];

const noModelAsk = askReintersect("summarise where the rollout stands.");

export const NO_MODEL_EVENTS = [
  noModelAsk,
  answerUnder(noModelAsk, [
    paragraphNode([
      textNode("I can't reply until "),
      personMentionNode(MAYA.id, MAYA.user.name),
      textNode(" connects a model in Settings. Mention me again after that."),
    ]),
  ]),
];

const agentThreadRoot = agentReply({
  askedBy: MAYA,
  minutesAgo: 12,
  content: documentNode([
    textParagraphNode(
      "The billing migration is ready apart from the rollback plan. Theo is writing it, and the EU freeze lifts on Monday.",
    ),
  ]),
});

export const AGENT_THREAD_EVENTS = bySortPath([
  agentThreadRoot,
  memberReply({
    author: THEO,
    minutesAgo: 9,
    threadRootId: agentThreadRoot.id,
    content: documentNode([textParagraphNode("Is the flag already in the staging config?")]),
  }),
  memberReply({
    author: PRIYA,
    minutesAgo: 6,
    threadRootId: agentThreadRoot.id,
    content: documentNode([
      paragraphNode([
        personMentionNode(THEO.id, THEO.user.name),
        textNode(" I'll pair with you on the rollback doc after lunch."),
      ]),
    ]),
  }),
  replyEvent({
    author: AGENT_ACTOR,
    triggeredBy: THEO,
    minutesAgo: 8,
    threadRootId: agentThreadRoot.id,
    content: documentNode([
      textParagraphNode(
        "Yes. It was added to staging on Tuesday and is still off. Production gets it with Friday's deploy.",
      ),
    ]),
  }),
]);

const referenceRow = (postId: string) => ({
  id: postId,
  teamId: BILLING_CIRCLE.id,
  title: documentNode([textParagraphNode("Billing migration plan")]),
  content: documentNode([textParagraphNode("Rollout steps, owners and the rollback plan.")]),
  createdAt: NOW - 3 * 24 * 60 * 60_000,
  ...postCountsFixture({ id: postId, commentCount: 9 }),
  author: memberActor(THEO),
  team: { ...BILLING_CIRCLE, slug: AGENT_REPLY_STORY_TEAM.slug },
});

const LINEAR_DETAILS: LinearReferenceDetails = {
  provider: "linear",
  identifier: "OPS-42",
  url: LINEAR_URL,
  title: "Write the billing rollback checklist",
  description: "Steps to turn the flag off and restore the previous invoice run.",
  status: "Todo",
  statusType: "unstarted",
  statusColor: "#e2e2e2",
  assignee: "Theo Lindqvist",
  priority: "High",
  priorityValue: 2,
  project: "Billing migration",
  teamName: "Operations",
  updatedAt: new Date(NOW).toISOString(),
};

export const agentReplyStoryReference = (
  target: ExternalReferenceTarget,
): ExternalReferenceDetails | undefined => {
  if (target.provider === "linear") return LINEAR_DETAILS;
  if (target.provider !== "reintersect" || target.kind !== "post") return undefined;
  if (target.identifier === PRIVATE_POST_ID) {
    return {
      provider: "reintersect",
      kind: "post",
      access: "restricted",
      identifier: target.identifier,
      url: target.url,
      title: "Conversation",
      description: null,
    };
  }

  return {
    provider: "reintersect",
    kind: "post",
    access: "full",
    identifier: target.identifier,
    url: target.url,
    title: "Billing migration plan",
    description: "Rollout steps, owners and the rollback plan.",
    circleId: BILLING_CIRCLE.id,
    circleName: BILLING_CIRCLE.name,
    circleSlug: AGENT_REPLY_STORY_TEAM.slug,
    circleEmoji: BILLING_CIRCLE.emoji,
    authorMemberId: THEO.id,
    authorName: THEO.user.name,
    replyCount: 9,
    createdAt: new Date(NOW - 3 * 24 * 60 * 60_000).toISOString(),
    lastActivityAt: new Date(NOW - 60 * 60_000).toISOString(),
    decision: null,
  };
};

interface StoryQueryArgs {
  id?: string;
  runId?: string;
  postId?: string;
}

export const agentReplyStoryView = (queryName: string | undefined, args: unknown) => {
  const { id, runId, postId } = (args ?? {}) as StoryQueryArgs;
  const runState = id === undefined ? undefined : RUN_STATES[id];
  const decisionState = runId === undefined ? undefined : DECISION_STATES[runId];

  switch (queryName) {
    case "ai.executionPreview": {
      if (runState === undefined) return { current: undefined, details: COMPLETE };

      const view = runStoryView({ state: runState, now: NOW });

      return { current: view.current && { ...view.current, id }, details: view.details };
    }
    case "decisions.runById": {
      if (decisionState === undefined) return { current: undefined, details: COMPLETE };

      const view = decisionBlockStoryView({
        state: decisionState,
        askedByViewer: false,
        queryName,
        args,
      });

      return { current: view.current && { ...view.current, id: runId }, details: view.details };
    }
    case "decisions.byId":
    case "decisions.nextForPost":
      return decisionBlockStoryView({ state: "published", askedByViewer: false, queryName, args });
    case "posts.reference":
      return {
        current: postId === PLAN_POST_ID ? referenceRow(postId) : undefined,
        details: COMPLETE,
      };
    default:
      return { current: undefined, details: COMPLETE };
  }
};
