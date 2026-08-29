import type { PrismaService } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type {
  ReintersectSearchCircleContext,
  ReintersectSearchResult,
  ReintersectSearchSubject,
} from "#services/reintersectSearch/types";
import {
  getCirclePermalink,
  getConversationPermalink,
  getPersonPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, pipe, Schema, Tuple } from "effect";
import { activeCircleWhere } from "#services/reintersectSearch/access";

const FormattedHit = Schema.Struct({
  contentWithoutMarkdown: Schema.optional(Schema.String),
  context: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String),
  summaryWithoutMarkdown: Schema.optional(Schema.String),
});

const IndexedSearchHit = Schema.Struct({
  id: Schema.String,
  authorName: Schema.optional(Schema.String),
  betterTitle: Schema.optional(Schema.String),
  contentWithoutMarkdown: Schema.optional(Schema.String),
  context: Schema.optional(Schema.String),
  createdAt: Schema.optional(Schema.Number),
  decidedAt: Schema.optional(Schema.Number),
  description: Schema.optional(Schema.NullOr(Schema.String)),
  emoji: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  postId: Schema.optional(Schema.String),
  slug: Schema.optional(Schema.String),
  subtitle: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String),
  summaryWithoutMarkdown: Schema.optional(Schema.String),
  teamId: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  titleWithoutMarkdown: Schema.optional(Schema.String),
  _federation: Schema.Struct({
    indexUid: Schema.String,
    queriesPosition: Schema.Number,
    weightedRankingScore: Schema.Number,
  }),
  _formatted: Schema.optional(FormattedHit),
});

export type IndexedSearchHit = Schema.Schema.Type<typeof IndexedSearchHit>;

export const decodeIndexedSearchHits = Schema.decodeUnknown(Schema.Array(IndexedSearchHit));

interface SearchCircle {
  readonly description: string | null;
  readonly emoji: string;
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

interface HydrateSearchResultsOptions {
  readonly circles: ReadonlyArray<SearchCircle>;
  readonly hits: ReadonlyArray<IndexedSearchHit>;
  readonly subject: ReintersectSearchSubject;
}

const idsForIndex = (hits: ReadonlyArray<IndexedSearchHit>, indexUid: string) =>
  pipe(
    hits,
    Array.filter((hit) => hit._federation.indexUid === indexUid),
    Array.map(({ id }) => id),
  );

const byId = <Value extends { readonly id: string }>(values: ReadonlyArray<Value>) =>
  HashMap.fromIterable(
    pipe(
      values,
      Array.map((value) => Tuple.make(value.id, value)),
    ),
  );

const circleContext = (circle: SearchCircle): ReintersectSearchCircleContext => ({
  emoji: circle.emoji,
  id: circle.id,
  name: circle.name,
  slug: circle.slug,
});

const excerpt = (...values: ReadonlyArray<string | null | undefined>) =>
  pipe(
    values,
    Array.findFirst((value): value is string => Boolean(value?.trim())),
    Option.map((value) => value.trim().slice(0, 600)),
    Option.getOrElse(() => ""),
  );

export const makeSearchResultHydrator = (db: PrismaService) =>
  Effect.fn("ai.reintersectSearch.hydrate")(function* ({
    circles,
    hits,
    subject,
  }: HydrateSearchResultsOptions) {
    const [conversations, decisions, people, replies] = yield* Effect.all([
      db.teamMessageBoardPost.findMany({
        where: {
          id: { in: idsForIndex(hits, "posts") },
          team: activeCircleWhere(subject),
        },
        select: {
          id: true,
          createdAt: true,
          teamId: true,
          author: {
            select: {
              user: {
                select: { firstName: true, lastName: true, name: true },
              },
            },
          },
        },
      }),
      db.teamMessageBoardPostDecision.findMany({
        where: {
          currentForPost: { isNot: null },
          id: { in: idsForIndex(hits, "decisions") },
          post: { team: activeCircleWhere(subject) },
        },
        select: {
          id: true,
          createdAt: true,
          postId: true,
          summaryText: true,
          titleText: true,
          post: { select: { teamId: true } },
        },
      }),
      db.member.findMany({
        where: {
          id: { in: idsForIndex(hits, "members") },
          deactivated: false,
          organizationId: subject.orgId,
        },
        select: {
          id: true,
          subtitle: true,
          user: { select: { firstName: true, lastName: true, name: true } },
        },
      }),
      db.teamMessageBoardPostComment.findMany({
        where: {
          id: { in: idsForIndex(hits, "comments") },
          post: { team: activeCircleWhere(subject) },
        },
        select: {
          id: true,
          createdAt: true,
          author: {
            select: {
              user: {
                select: { firstName: true, lastName: true, name: true },
              },
            },
          },
          post: { select: { id: true, teamId: true, title: true } },
          repliesToId: true,
        },
      }),
    ]);

    const resolvedReplies = yield* Effect.forEach(replies, (reply) =>
      convertToPlainText("title", reply.post.title as JSONContent).pipe(
        Effect.map((conversationTitle) => ({ ...reply, conversationTitle })),
      ),
    );

    const circlesById = byId(circles);
    const conversationsById = byId(conversations);
    const decisionsById = byId(decisions);
    const peopleById = byId(people);
    const repliesById = byId(resolvedReplies);

    return pipe(
      hits,
      Array.filterMap((hit): Option.Option<ReintersectSearchResult> => {
        if (hit._federation.indexUid === "circles")
          return pipe(
            HashMap.get(circlesById, hit.id),
            Option.map((circle) => ({
              kind: "circle" as const,
              description: circle.description,
              emoji: circle.emoji,
              id: circle.id,
              name: circle.name,
              slug: circle.slug,
              url: getCirclePermalink({ origin: appUrl, teamSlug: circle.slug }),
            })),
          );

        if (hit._federation.indexUid === "members")
          return pipe(
            HashMap.get(peopleById, hit.id),
            Option.map((person) => ({
              kind: "person" as const,
              id: person.id,
              name: userDisplayName(person.user),
              subtitle: person.subtitle,
              url: getPersonPermalink({ origin: appUrl, personId: person.id }),
            })),
          );

        if (hit._federation.indexUid === "posts")
          return pipe(
            Option.all({
              circle: pipe(
                HashMap.get(conversationsById, hit.id),
                Option.flatMap((conversation) => HashMap.get(circlesById, conversation.teamId)),
              ),
              conversation: HashMap.get(conversationsById, hit.id),
            }),
            Option.map(({ circle, conversation }) => ({
              kind: "conversation" as const,
              authorName: userDisplayName(conversation.author.user),
              circle: circleContext(circle),
              createdAt: conversation.createdAt,
              excerpt: excerpt(
                hit._formatted?.summaryWithoutMarkdown,
                hit._formatted?.contentWithoutMarkdown,
                hit.summaryWithoutMarkdown,
                hit.contentWithoutMarkdown,
              ),
              id: conversation.id,
              title: excerpt(hit.betterTitle, hit.titleWithoutMarkdown, "Untitled conversation"),
              url: getConversationPermalink({
                origin: appUrl,
                postId: conversation.id,
                teamSlug: circle.slug,
              }),
            })),
          );

        if (hit._federation.indexUid === "comments")
          return pipe(
            Option.all({
              circle: pipe(
                HashMap.get(repliesById, hit.id),
                Option.flatMap((reply) => HashMap.get(circlesById, reply.post.teamId)),
              ),
              reply: HashMap.get(repliesById, hit.id),
            }),
            Option.map(({ circle, reply }) => ({
              kind: "reply" as const,
              authorName: userDisplayName(reply.author.user),
              circle: circleContext(circle),
              conversationId: reply.post.id,
              conversationTitle: reply.conversationTitle,
              createdAt: reply.createdAt,
              excerpt: excerpt(hit._formatted?.contentWithoutMarkdown, hit.contentWithoutMarkdown),
              id: reply.id,
              url: getReplyPermalink({
                origin: appUrl,
                parentReplyId: reply.repliesToId,
                postId: reply.post.id,
                replyId: reply.id,
                teamSlug: circle.slug,
              }),
            })),
          );

        if (hit._federation.indexUid === "decisions")
          return pipe(
            Option.all({
              circle: pipe(
                HashMap.get(decisionsById, hit.id),
                Option.flatMap((decision) => HashMap.get(circlesById, decision.post.teamId)),
              ),
              decision: HashMap.get(decisionsById, hit.id),
            }),
            Option.map(({ circle, decision }) => ({
              kind: "decision" as const,
              circle: circleContext(circle),
              conversationId: decision.postId,
              decidedAt: decision.createdAt,
              excerpt: excerpt(
                hit._formatted?.summary,
                hit._formatted?.context,
                decision.summaryText,
                hit.summary,
                hit.context,
              ),
              id: decision.id,
              title: decision.titleText,
              url: getConversationPermalink({
                origin: appUrl,
                postId: decision.postId,
                teamSlug: circle.slug,
              }),
            })),
          );

        return Option.none();
      }),
    );
  });
