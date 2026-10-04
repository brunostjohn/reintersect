import type { JSONContent } from "@tiptap/core";
import type {
  ReintersectSearchCircle,
  ReintersectSearchResult,
  ReintersectSearchSubject,
} from "#services/reintersectSearch/types";
import { ACTOR_IDENTITY_SELECT, type PrismaService } from "@reintersect/database";
import {
  getCirclePermalink,
  getConversationPermalink,
  getPersonPermalink,
  getReplyPermalink,
} from "@reintersect/effect/schema";
import { CallSummaryDocumentKindSchema } from "@reintersect/effect/types";
import { actorIdentity, appUrl, userDisplayName } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Match, Option, pipe, Schema } from "effect";
import { sharedRepliesOnly } from "#ai/tools/audience";
import { CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import {
  callIdOfHit,
  collapseCallHits,
  makeCallResultHydrator,
} from "#services/reintersectSearch/callResults";
import { collapseFileHits, fileIdOfHit } from "#services/reintersectSearch/fileHits";
import { makeFileResultHydrator } from "#services/reintersectSearch/fileResults";
import { byId, circleContext, excerpt } from "#services/reintersectSearch/format";
import { makeImportedMessageResultHydrator } from "#services/reintersectSearch/importedMessageResults";

const FormattedHit = Schema.Struct({
  caption: Schema.optional(Schema.String),
  contentWithoutMarkdown: Schema.optional(Schema.String),
  context: Schema.optional(Schema.String),
  extractedText: Schema.optional(Schema.String),
  ocrText: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String),
  summaryWithoutMarkdown: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  threadText: Schema.optional(Schema.String),
});

const IndexedSearchHit = Schema.Struct({
  id: Schema.String,
  authorName: Schema.optional(Schema.String),
  betterTitle: Schema.optional(Schema.String),
  callId: Schema.optional(Schema.String),
  caption: Schema.optional(Schema.String),
  contentWithoutMarkdown: Schema.optional(Schema.String),
  context: Schema.optional(Schema.String),
  conversationId: Schema.optional(Schema.String),
  createdAt: Schema.optional(Schema.Number),
  decidedAt: Schema.optional(Schema.Number),
  description: Schema.optional(Schema.NullOr(Schema.String)),
  emoji: Schema.optional(Schema.String),
  fileUploadId: Schema.optional(Schema.String),
  kind: Schema.optional(Schema.String),
  label: Schema.optional(Schema.String),
  messageId: Schema.optional(Schema.NullOr(Schema.String)),
  name: Schema.optional(Schema.String),
  number: Schema.optional(Schema.Number),
  segmentSeq: Schema.optional(Schema.NullOr(Schema.Number)),
  slug: Schema.optional(Schema.String),
  speakerName: Schema.optional(Schema.NullOr(Schema.String)),
  startMs: Schema.optional(Schema.Number),
  subtitle: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String),
  summaryKind: Schema.optional(Schema.NullOr(CallSummaryDocumentKindSchema)),
  summaryWithoutMarkdown: Schema.optional(Schema.String),
  teamId: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  threadText: Schema.optional(Schema.String),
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

export interface HydrateSearchResultsOptions {
  readonly circles: ReadonlyArray<ReintersectSearchCircle>;
  readonly hits: ReadonlyArray<IndexedSearchHit>;
  readonly subject: ReintersectSearchSubject;
}

const idsForIndex = (hits: ReadonlyArray<IndexedSearchHit>, indexUid: string) =>
  pipe(
    hits,
    Array.filter((hit) => hit._federation.indexUid === indexUid),
    Array.map(({ id }) => id),
  );

export const makeSearchResultHydrator = (db: PrismaService) => {
  const hydrateFiles = makeFileResultHydrator(db);
  const hydrateImportedMessages = makeImportedMessageResultHydrator(db);
  const hydrateCalls = makeCallResultHydrator(db);

  return Effect.fn("ai.reintersectSearch.hydrate")(function* ({
    circles,
    hits,
    subject,
  }: HydrateSearchResultsOptions) {
    const sharedOnly = yield* sharedRepliesOnly;

    const [conversations, decisions, people, replies, filesById, importedMessagesById, callsById] =
      yield* Effect.all([
        db.teamMessageBoardPost.findMany({
          where: {
            id: { in: idsForIndex(hits, "posts") },
            team: activeCircleWhere(subject),
          },
          select: {
            id: true,
            createdAt: true,
            teamId: true,
            author: { select: ACTOR_IDENTITY_SELECT },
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
            ...(sharedOnly ? CONNECT_SHARED_REPLY_WHERE : {}),
          },
          select: {
            id: true,
            createdAt: true,
            author: { select: ACTOR_IDENTITY_SELECT },
            post: { select: { id: true, teamId: true, title: true } },
            repliesToId: true,
          },
        }),
        hydrateFiles({ circles, hits, subject }),
        hydrateImportedMessages({ circles, hits, subject }),
        hydrateCalls({ circles, hits, subject }),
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
      collapseCallHits(collapseFileHits(hits)),
      Array.filterMap(
        (hit): Option.Option<ReintersectSearchResult> =>
          Match.value(hit._federation.indexUid).pipe(
            Match.when("circles", () =>
              pipe(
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
              ),
            ),
            Match.when("members", () =>
              pipe(
                HashMap.get(peopleById, hit.id),
                Option.map((person) => ({
                  kind: "person" as const,
                  id: person.id,
                  name: userDisplayName(person.user),
                  subtitle: person.subtitle,
                  url: getPersonPermalink({ origin: appUrl, personId: person.id }),
                })),
              ),
            ),
            Match.when("posts", () =>
              pipe(
                Option.all({
                  circle: pipe(
                    HashMap.get(conversationsById, hit.id),
                    Option.flatMap((conversation) => HashMap.get(circlesById, conversation.teamId)),
                  ),
                  conversation: HashMap.get(conversationsById, hit.id),
                }),
                Option.map(({ circle, conversation }) => ({
                  kind: "conversation" as const,
                  authorName: actorIdentity(conversation.author).name,
                  circle: circleContext(circle),
                  createdAt: conversation.createdAt,
                  excerpt: excerpt(
                    hit._formatted?.summaryWithoutMarkdown,
                    hit._formatted?.contentWithoutMarkdown,
                    hit.summaryWithoutMarkdown,
                    hit.contentWithoutMarkdown,
                  ),
                  id: conversation.id,
                  title: excerpt(
                    hit.betterTitle,
                    hit.titleWithoutMarkdown,
                    "Untitled conversation",
                  ),
                  url: getConversationPermalink({
                    origin: appUrl,
                    postId: conversation.id,
                    teamSlug: circle.slug,
                  }),
                })),
              ),
            ),
            Match.when("comments", () =>
              pipe(
                Option.all({
                  circle: pipe(
                    HashMap.get(repliesById, hit.id),
                    Option.flatMap((reply) => HashMap.get(circlesById, reply.post.teamId)),
                  ),
                  reply: HashMap.get(repliesById, hit.id),
                }),
                Option.map(({ circle, reply }) => ({
                  kind: "reply" as const,
                  authorName: actorIdentity(reply.author).name,
                  circle: circleContext(circle),
                  conversationId: reply.post.id,
                  conversationTitle: reply.conversationTitle,
                  createdAt: reply.createdAt,
                  excerpt: excerpt(
                    hit._formatted?.contentWithoutMarkdown,
                    hit.contentWithoutMarkdown,
                  ),
                  id: reply.id,
                  url: getReplyPermalink({
                    origin: appUrl,
                    parentReplyId: reply.repliesToId,
                    postId: reply.post.id,
                    replyId: reply.id,
                    teamSlug: circle.slug,
                  }),
                })),
              ),
            ),
            Match.when("decisions", () =>
              pipe(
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
              ),
            ),
            Match.when("importedMessages", () => HashMap.get(importedMessagesById, hit.id)),
            Match.when("calls", () =>
              Option.flatMap(callIdOfHit(hit), (id) => HashMap.get(callsById, id)),
            ),
            Match.whenOr("assets", "assetParts", () =>
              Option.flatMap(fileIdOfHit(hit), (id) => HashMap.get(filesById, id)),
            ),
            Match.orElse(() => Option.none()),
          ),
      ),
    );
  });
};
