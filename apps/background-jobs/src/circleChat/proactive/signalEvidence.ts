import type { ConversationEvidence, DecisionEvidence } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Duration, Effect, HashMap, Option, Order, pipe } from "effect";

export const LIVE_CONVERSATION_WINDOW = Duration.days(7);

const DECISION_PARTICIPANTS = 3;

const CONVERSATION_TOP_PARTICIPANTS = 2;

const LIVE_PHASES = ["discussing", "waiting", "agreed", "doing"] as const;

export const byScore = <A extends { readonly score: number }>() =>
  Order.reverse(Order.mapInput(Order.number, ({ score }: A) => score));

export interface ScoredLookupOptions {
  readonly audienceCircleIds: ReadonlyArray<string>;
  readonly scores: HashMap.HashMap<string, number>;
}

export const loadDecisionEvidence = Effect.fn("circleChat.proactive.signals.decisions")(function* ({
  audienceCircleIds,
  scores,
}: ScoredLookupOptions) {
  const db = yield* PrismaService;

  const ids = Array.fromIterable(HashMap.keys(scores));

  if (!Array.isNonEmptyReadonlyArray(ids)) return Array.empty<DecisionEvidence>();

  const rows = yield* db.teamMessageBoardPostDecision.findMany({
    where: {
      id: { in: ids },
      currentForPost: { isNot: null },
      post: { mergedIntoPostId: null, teamId: { in: [...audienceCircleIds] } },
    },
    select: {
      id: true,
      postId: true,
      titleText: true,
      summaryText: true,
      createdAt: true,
      post: { select: { team: { select: { id: true, slug: true, name: true } } } },
      participants: {
        orderBy: { rank: "asc" },
        take: DECISION_PARTICIPANTS,
        select: { memberId: true },
      },
    },
  });

  return pipe(
    rows,
    Array.map(
      (row): DecisionEvidence => ({
        decisionId: row.id,
        postId: row.postId,
        circle: row.post.team,
        title: row.titleText,
        summary: row.summaryText,
        decidedAtMs: row.createdAt.getTime(),
        participantIds: Array.map(row.participants, ({ memberId }) => memberId),
        permalink: getConversationPermalink({
          origin: appUrl,
          teamSlug: row.post.team.slug,
          postId: row.postId,
        }),
        score: Option.getOrElse(HashMap.get(scores, row.id), () => 0),
      }),
    ),
    Array.sort(byScore<DecisionEvidence>()),
  );
});

export interface ConversationLookupOptions extends ScoredLookupOptions {
  readonly nowMs: number;
}

export const loadConversationEvidence = Effect.fn("circleChat.proactive.signals.conversations")(
  function* ({ audienceCircleIds, scores, nowMs }: ConversationLookupOptions) {
    const db = yield* PrismaService;

    const ids = Array.fromIterable(HashMap.keys(scores));

    if (!Array.isNonEmptyReadonlyArray(ids)) return Array.empty<ConversationEvidence>();

    const rows = yield* db.conversationCard.findMany({
      where: {
        id: { in: ids },
        teamId: { in: [...audienceCircleIds] },
        phase: { in: [...LIVE_PHASES] },
        lastMessageAt: { gte: new Date(nowMs - Duration.toMillis(LIVE_CONVERSATION_WINDOW)) },
        post: { mergedIntoPostId: null },
      },
      select: {
        id: true,
        titleText: true,
        team: { select: { id: true, slug: true, name: true } },
        members: {
          where: { messageCount: { gt: 0 } },
          orderBy: [{ messageCount: "desc" }, { id: "asc" }],
          take: CONVERSATION_TOP_PARTICIPANTS,
          select: { memberId: true },
        },
      },
    });

    return pipe(
      rows,
      Array.map(
        (row): ConversationEvidence => ({
          postId: row.id,
          circle: row.team,
          title: row.titleText,
          topParticipantIds: Array.map(row.members, ({ memberId }) => memberId),
          permalink: getConversationPermalink({
            origin: appUrl,
            teamSlug: row.team.slug,
            postId: row.id,
          }),
          score: Option.getOrElse(HashMap.get(scores, row.id), () => 0),
        }),
      ),
      Array.sort(byScore<ConversationEvidence>()),
    );
  },
);
