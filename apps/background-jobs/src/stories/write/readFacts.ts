import type { ActorKind } from "@reintersect/database/generatedClient";
import type { StoryEvidenceSpeaker } from "#stories/voice/types";
import type { StoryReadFacts } from "#stories/write/loopTypes";
import { PrismaService } from "@reintersect/database";
import {
  agentChatSourceKey,
  conversationSourceKey,
  decisionSourceKey,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, DateTime, Effect, HashMap, Option } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { gateOfConversation, loadUngatedCircleIds } from "#stories/access/gateOf";
import { memoMessageSpeakers, STORY_MEMO_SELECT } from "#stories/voice/memoSpeakers";
import { provenanceKey } from "#stories/write/blockList";
import { commentProvenanceKind, provenanceGate } from "#stories/write/evidence/draft";
import { storyPhaseOfConversation } from "#stories/write/evidence/phase";

const PERSON_ACTOR_KINDS = [
  "member",
  "imported",
  "external",
] as const satisfies ReadonlyArray<ActorKind>;

export interface ReadFactsOptions {
  readonly organizationId: string;
  readonly ids: ReadonlyArray<string>;
}

const loadGateOfCircle = Effect.fn("stories.write.read.gateOfCircle")(function* ({
  organizationId,
  ids,
}: ReadFactsOptions) {
  const ungated = yield* loadUngatedCircleIds({ organizationId, teamIds: ids });

  return (teamId: string) => Option.getOrNull(gateOfConversation({ teamId }, ungated));
});

export const loadCircleGates = Effect.fn("stories.write.read.circleGates")(function* (
  options: ReadFactsOptions,
) {
  const gateOf = yield* loadGateOfCircle(options);

  return HashMap.fromIterable(
    Array.map(Array.dedupe(options.ids), (teamId) => [teamId, gateOf(teamId)] as const),
  );
});

interface MessageFactsInput {
  readonly id: string;
  readonly provenanceKind: "post" | "reply" | "chat_message";
  readonly gate: StoryGate | null;
  readonly createdAt: Date;
  readonly authorMemberId: string | null;
  readonly postId: Option.Option<string>;
  readonly speakers: ReadonlyArray<StoryEvidenceSpeaker>;
}

const messageFacts = ({
  id,
  provenanceKind,
  gate,
  createdAt,
  authorMemberId,
  postId,
  speakers,
}: MessageFactsInput) => {
  const provenance = { kind: provenanceKind, ref: id, quote: null, ...provenanceGate(gate) };

  return {
    kind: "message",
    provenance,
    gate,
    at: DateTime.unsafeFromDate(createdAt),
    authorMemberId,
    sourceKey: Option.match(postId, {
      onNone: () => provenanceKey(provenance),
      onSome: conversationSourceKey,
    }),
    phase: null,
    speakers,
  } satisfies StoryReadFacts;
};

export const loadMessageFacts = Effect.fn("stories.write.read.messages")(function* ({
  organizationId,
  ids,
}: ReadFactsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, StoryReadFacts>();

  const unique = Array.dedupe(ids);
  const person = { kind: { in: [...PERSON_ACTOR_KINDS] } };
  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: unique }, fromChat: false, team: { orgId: organizationId }, author: person },
    select: { id: true, teamId: true, createdAt: true, author: { select: { memberId: true } } },
  });
  const comments = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      id: { in: unique },
      internal: false,
      author: person,
      OR: [{ team: { orgId: organizationId } }, { post: { team: { orgId: organizationId } } }],
    },
    select: {
      id: true,
      postId: true,
      teamId: true,
      content: true,
      createdAt: true,
      author: { select: { memberId: true } },
      post: { select: { teamId: true } },
      streamEntry: { select: { id: true } },
      voiceMemos: { select: STORY_MEMO_SELECT },
    },
  });
  const placed = Array.filterMap(comments, (comment) =>
    Option.map(Option.fromNullable(comment.teamId ?? comment.post?.teamId), (teamId) => ({
      comment,
      teamId,
    })),
  );
  const gateOf = yield* loadGateOfCircle({
    organizationId,
    ids: [
      ...Array.map(posts, ({ teamId }) => teamId),
      ...Array.map(placed, ({ teamId }) => teamId),
    ],
  });

  return HashMap.fromIterable([
    ...Array.map(
      posts,
      (post) =>
        [
          post.id,
          messageFacts({
            id: post.id,
            provenanceKind: "post",
            gate: gateOf(post.teamId),
            createdAt: post.createdAt,
            authorMemberId: post.author.memberId,
            postId: Option.some(post.id),
            speakers: [],
          }),
        ] as const,
    ),
    ...Array.map(
      placed,
      ({ comment, teamId }) =>
        [
          comment.id,
          messageFacts({
            id: comment.id,
            provenanceKind: commentProvenanceKind(comment.streamEntry),
            gate: gateOf(teamId),
            createdAt: comment.createdAt,
            authorMemberId: comment.author.memberId,
            postId: Option.fromNullable(comment.postId),
            speakers: memoMessageSpeakers({
              content: comment.content,
              memos: comment.voiceMemos,
            }),
          }),
        ] as const,
    ),
  ]);
});

export const loadDecisionFacts = Effect.fn("stories.write.read.decisions")(function* ({
  organizationId,
  ids,
}: ReadFactsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, StoryReadFacts>();

  const rows = yield* db.teamMessageBoardPostDecision.findMany({
    where: { id: { in: Array.dedupe(ids) }, post: { team: { orgId: organizationId } } },
    select: { id: true, createdAt: true, resolvedById: true, post: { select: { teamId: true } } },
  });
  const gateOf = yield* loadGateOfCircle({
    organizationId,
    ids: Array.map(rows, ({ post }) => post.teamId),
  });

  return HashMap.fromIterable(
    Array.map(rows, ({ id, createdAt, resolvedById, post }) => {
      const gate = gateOf(post.teamId);

      return [
        id,
        {
          kind: "decision",
          provenance: { kind: "decision", ref: id, quote: null, ...provenanceGate(gate) },
          gate,
          at: DateTime.unsafeFromDate(createdAt),
          authorMemberId: resolvedById,
          sourceKey: decisionSourceKey(id),
          phase: null,
        } satisfies StoryReadFacts,
      ] as const;
    }),
  );
});

export const loadCardFacts = Effect.fn("stories.write.read.cards")(function* ({
  organizationId,
  ids,
}: ReadFactsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, StoryReadFacts>();

  const cards = yield* db.conversationCard.findMany({
    where: { id: { in: Array.dedupe(ids) }, team: { orgId: organizationId } },
    select: { id: true, teamId: true, phase: true, phaseChangedAt: true },
  });
  const gateOf = yield* loadGateOfCircle({
    organizationId,
    ids: Array.map(cards, ({ teamId }) => teamId),
  });

  return HashMap.fromIterable(
    Array.map(cards, ({ id, teamId, phase, phaseChangedAt }) => {
      const gate = gateOf(teamId);

      return [
        id,
        {
          kind: "cardLine",
          provenance: { kind: "post", ref: id, quote: null, ...provenanceGate(gate) },
          gate,
          at: DateTime.unsafeFromDate(phaseChangedAt),
          authorMemberId: null,
          sourceKey: conversationSourceKey(id),
          phase: storyPhaseOfConversation(phase),
        } satisfies StoryReadFacts,
      ] as const;
    }),
  );
});

export interface AgentAnswerFactsOptions extends ReadFactsOptions {
  readonly chatId: string;
  readonly gate: StoryGate | null;
}

export const loadAgentAnswerFacts = Effect.fn("stories.write.read.agentAnswers")(function* ({
  chatId,
  gate,
  ids,
}: AgentAnswerFactsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, StoryReadFacts>();

  const answers = yield* db.memberAgentConversationAssistantMessage.findMany({
    where: { id: { in: Array.dedupe(ids) }, conversationId: chatId, completedAt: { not: null } },
    select: { id: true, createdAt: true },
  });

  return HashMap.fromIterable(
    Array.map(
      answers,
      ({ id, createdAt }) =>
        [
          id,
          {
            kind: "agentAnswer",
            provenance: { kind: "agent_message", ref: id, quote: null, ...provenanceGate(gate) },
            gate,
            at: DateTime.unsafeFromDate(createdAt),
            authorMemberId: null,
            sourceKey: agentChatSourceKey(chatId),
            phase: null,
          } satisfies StoryReadFacts,
        ] as const,
    ),
  );
});
