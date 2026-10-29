import type { HomeBriefEvent } from "@reintersect/effect/schema";
import type { HomeBriefConversationContext } from "./types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { homeBriefCitationOf } from "@reintersect/effect/schema";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashSet, Option, Order, pipe } from "effect";
import { actorLabel, briefText } from "#ai/execute/text";
import { documentVoiceMemoTexts } from "#ai/voiceMemoTexts";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const BRIEF_CONTEXT_RECENT_MESSAGES = 4;

export const BRIEF_CONTEXT_EVIDENCE_MESSAGES = 4;

export const BRIEF_CONTEXT_TEXT_MAX = 600;

export const BRIEF_CONTEXT_DECISION_MAX = 1800;

export const boundedText = (text: string | null, max = BRIEF_CONTEXT_TEXT_MAX) =>
  Option.getOrNull(
    pipe(
      Option.fromNullable(text),
      Option.map((value) => briefText(value).trim()),
      Option.filter((value) => value.length > 0),
      Option.map((value) =>
        value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`,
      ),
    ),
  );

interface LoadHomeBriefContextOptions {
  readonly memberId: string;
  readonly events: ReadonlyArray<HomeBriefEvent>;
  readonly endedAt: Date;
}

export const loadHomeBriefContext = Effect.fn("home.brief.loadContext")(function* ({
  memberId,
  events,
  endedAt,
}: LoadHomeBriefContextOptions) {
  const db = yield* PrismaService;

  const requests = pipe(
    events,
    Array.filterMap((event) => {
      const citation = homeBriefCitationOf(event);

      return citation.kind === "conversation"
        ? Option.some({
            postId: citation.id,
            messageIds: [
              ...Option.toArray(Option.fromNullable(citation.messageId)),
              ...event.messageIds,
            ],
          })
        : Option.none();
    }),
  );
  if (Array.isEmptyReadonlyArray(requests)) return [];

  const readableMessage = {
    ...PUBLISHED_COMMENT,
    internal: false,
    createdAt: { lte: endedAt },
    OR: [{ editedAt: null }, { editedAt: { lte: endedAt } }],
  };
  const messageSelect = {
    id: true,
    postId: true,
    content: true,
    createdAt: true,
    author: { select: ACTOR_IDENTITY_SELECT },
  } as const;
  const posts = yield* db.teamMessageBoardPost.findMany({
    where: {
      id: { in: Array.dedupe(Array.map(requests, ({ postId }) => postId)) },
      mergedIntoPostId: null,
      team: { teamMembers: { some: { memberId, disabled: false } } },
    },
    select: {
      id: true,
      team: { select: { orgId: true } },
      card: {
        select: {
          phase: true,
          whereStands: true,
          agreedStatement: true,
          agreedMessageId: true,
          updatedAt: true,
        },
      },
      currentDecision: {
        select: { titleText: true, summaryText: true, createdAt: true, updatedAt: true },
      },
      comments: {
        where: readableMessage,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: BRIEF_CONTEXT_RECENT_MESSAGES,
        select: messageSelect,
      },
    },
  });
  const readableIds = HashSet.fromIterable(Array.map(posts, ({ id }) => id));
  const evidenceIds = Array.dedupe([
    ...pipe(
      Array.filter(requests, ({ postId }) => HashSet.has(readableIds, postId)),
      Array.flatMap(({ messageIds }) => messageIds),
    ),
    ...Array.filterMap(posts, ({ card }) => Option.fromNullable(card?.agreedMessageId)),
  ]);
  const evidence = Array.isEmptyReadonlyArray(evidenceIds)
    ? []
    : yield* db.teamMessageBoardPostComment.findMany({
        where: {
          ...readableMessage,
          id: { in: evidenceIds },
          postId: { in: Array.map(posts, ({ id }) => id) },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: messageSelect,
      });

  return yield* Effect.forEach(posts, (post) =>
    Effect.gen(function* () {
      const { id, team, card, currentDecision, comments } = post;
      const citedIds = Array.dedupe([
        ...Option.toArray(Option.fromNullable(card?.agreedMessageId)),
        ...pipe(
          Array.filter(requests, ({ postId }) => postId === id),
          Array.flatMap(({ messageIds }) => messageIds),
        ),
      ]);
      const cited = pipe(
        citedIds,
        Array.filterMap((messageId) =>
          Array.findFirst(evidence, (message) => message.postId === id && message.id === messageId),
        ),
        Array.take(BRIEF_CONTEXT_EVIDENCE_MESSAGES),
      );
      const rows = pipe(
        [...cited, ...comments],
        Array.dedupeWith((left, right) => left.id === right.id),
        Array.sortWith((message) => message.createdAt.getTime(), Order.number),
      );
      const voiceMemos = yield* documentVoiceMemoTexts({
        organizationId: team.orgId,
        documents: Array.map(rows, ({ content }) => content),
      });
      const messages = yield* Effect.forEach(rows, (message) =>
        convertToPlainText("comments", message.content, { voiceMemos }).pipe(
          Effect.map((value) =>
            Option.map(Option.fromNullable(boundedText(value)), (text) => ({
              author: actorLabel(message.author),
              text,
              at: message.createdAt.toISOString(),
            })),
          ),
          Effect.catchTag("ConvertToTextError", () => Effect.succeed(Option.none())),
        ),
      );

      return {
        postId: id,
        state:
          card !== null && card.updatedAt <= endedAt
            ? {
                phase: card.phase,
                whereStands: boundedText(card.whereStands),
                agreedStatement: boundedText(card.agreedStatement),
              }
            : null,
        decision:
          currentDecision !== null &&
          currentDecision.createdAt <= endedAt &&
          currentDecision.updatedAt <= endedAt
            ? {
                title: boundedText(currentDecision.titleText) ?? "",
                summary: boundedText(currentDecision.summaryText, BRIEF_CONTEXT_DECISION_MAX) ?? "",
                recordedAt: currentDecision.createdAt.toISOString(),
              }
            : null,
        messages: Array.getSomes(messages),
      } satisfies HomeBriefConversationContext;
    }),
  );
});
