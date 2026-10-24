import type {
  CircleAgentOutcome,
  CircleAgentTrigger,
  CircleAgentTurnStatus,
  PostReplyHintStatus,
  ReferenceContextStatus,
} from "@reintersect/database/generatedClient";
import type { ProactiveCase } from "@reintersect/effect/schema/circleChat";
import { PrismaService } from "@reintersect/database";
import { webRef } from "@reintersect/effect/schema";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { PERSON_TURN_TRIGGERS } from "./ledger.ts";

export const VOICE_POST_ID = "voice-post";

export const VOICE_MESSAGE_ID = "voice-message";

export const VOICE_NOW = new Date("2026-10-22T12:00:00.000Z");

const MILLIS_PER_MINUTE = 60_000;

export const minutesBefore = (minutes: number) =>
  new Date(VOICE_NOW.getTime() - minutes * MILLIS_PER_MINUTE);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export interface VoiceMessageFixture {
  readonly id: string;
  readonly postId: string | null;
}

export const seedVoiceMessage = Effect.fn("test.voice.seedMessage")(function* ({
  id,
  postId,
}: VoiceMessageFixture) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      postId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      content: doc(`Message ${id}`),
    },
  });
});

export const seedVoiceConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: VOICE_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Digest windows"),
      content: doc("We keep arguing about digest windows."),
    },
  });
  yield* db.conversationCard.create({
    data: { id: VOICE_POST_ID, teamId: ALL_HANDS_TEAM_ID, titleText: "Digest windows" },
  });
  yield* seedVoiceMessage({ id: VOICE_MESSAGE_ID, postId: VOICE_POST_ID });
});

export interface VoiceTurnFixture {
  readonly id: string;
  readonly postId: string;
  readonly status: CircleAgentTurnStatus;
  readonly trigger?: CircleAgentTrigger;
  readonly outcome?: CircleAgentOutcome;
  readonly sourceReplyId?: string;
  readonly createdAt?: Date;
  readonly completedAt?: Date;
}

export const seedVoiceTurn = Effect.fn("test.voice.seedTurn")(function* ({
  id,
  postId,
  status,
  trigger = "explicit",
  outcome,
  sourceReplyId,
  createdAt,
  completedAt,
}: VoiceTurnFixture) {
  const db = yield* PrismaService;

  return yield* db.circleAgentTurn.create({
    data: {
      id,
      sourceKey: `voice-turn-${id}`,
      organizationId: REINTERSECT_ORG_ID,
      postId,
      sourceReplyId,
      trigger,
      triggeredByMemberId: Array.contains(PERSON_TURN_TRIGGERS, trigger) ? BRUNO_MEMBER_ID : null,
      status,
      outcome,
      agentReplyId: `${id}-reply`,
      runConversationId: `${id}-run`,
      chatConversationId: `${id}-chat`,
      decisionRunId: `${id}-decision`,
      resultDecisionId: `${id}-result`,
      createdAt,
      completedAt,
    },
    select: { id: true },
  });
});

export interface VoiceProactiveFixture {
  readonly id: string;
  readonly kind?: ProactiveCase;
  readonly postId?: string;
  readonly anchorMessageId?: string;
  readonly createdAt: Date;
}

export const seedVoiceProactive = Effect.fn("test.voice.seedProactive")(function* ({
  id,
  kind = "who_knows",
  postId,
  anchorMessageId,
  createdAt,
}: VoiceProactiveFixture) {
  const db = yield* PrismaService;

  yield* seedVoiceMessage({ id: `${id}-message`, postId: postId ?? null });

  return yield* db.proactiveMessage.create({
    data: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      messageId: `${id}-message`,
      kind,
      postId,
      anchorMessageId,
      createdAt,
    },
    select: { id: true },
  });
});

export const VOICE_HINT_ANSWER = "Digest windows are four hours.";

export interface VoiceHintFixture {
  readonly replyId: string;
  readonly status: PostReplyHintStatus;
  readonly postId?: string;
  readonly updatedAt?: Date;
}

export const seedVoiceHint = Effect.fn("test.voice.seedHint")(function* ({
  replyId,
  status,
  postId,
  updatedAt,
}: VoiceHintFixture) {
  const db = yield* PrismaService;

  return yield* db.postReplyHint.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId,
      replyId,
      status,
      answer: status === "answered" ? VOICE_HINT_ANSWER : null,
      citations: [],
      promptVersion: "test",
      modelId: "test",
      createdAt: updatedAt,
      updatedAt,
    },
    select: { id: true },
  });
});

export interface VoiceWhyNoteFixture {
  readonly commentId: string;
  readonly url: string;
  readonly status: ReferenceContextStatus;
  readonly generatedAt?: Date;
}

export const seedVoiceWhyNote = Effect.fn("test.voice.seedWhyNote")(function* ({
  commentId,
  url,
  status,
  generatedAt,
}: VoiceWhyNoteFixture) {
  const db = yield* PrismaService;

  const externalRef = webRef(url);

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef,
      url,
      title: "Stalled jobs",
      description: "How BullMQ detects stalled jobs.",
      details: {},
    },
  });

  return yield* db.referenceContext.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      commentId,
      hostKey: commentId,
      provider: "Web",
      externalRef,
      status,
      line: status === "ready" ? "Explains the double runs." : null,
      generatedAt,
      updatedAt: generatedAt,
    },
    select: { id: true },
  });
});
