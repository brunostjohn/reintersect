import type {
  ReintersectSearchAppInstall,
  ReintersectSearchCircle,
  ReintersectSearchResult,
  ReintersectSearchSubject,
} from "#services/reintersectSearch/types";
import { ACTOR_IDENTITY_SELECT, type PrismaService } from "@reintersect/database";
import {
  getCirclePermalink,
  getConversationPermalink,
  getPersonPermalink,
} from "@reintersect/effect/schema";
import { CallSummaryDocumentKindSchema } from "@reintersect/effect/types";
import { actorIdentity, appUrl, userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Match, Option, pipe, Schema } from "effect";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { appObjectResultsById } from "#services/reintersectSearch/appObjectResults";
import {
  callIdOfHit,
  collapseCallHits,
  makeCallResultHydrator,
} from "#services/reintersectSearch/callResults";
import { makeDirectMessageResultHydrator } from "#services/reintersectSearch/directMessageResults";
import { collapseFileHits, fileIdOfHit } from "#services/reintersectSearch/fileHits";
import { makeFileResultHydrator } from "#services/reintersectSearch/fileResults";
import { byId, circleContext, excerpt } from "#services/reintersectSearch/format";
import { makeImportedMessageResultHydrator } from "#services/reintersectSearch/importedMessageResults";
import { makeMessageResultHydrator } from "#services/reintersectSearch/messageResults";
import { makeStoryResultHydrator } from "#services/reintersectSearch/storyResults";

const FormattedHit = Schema.Struct({
  body: Schema.optional(Schema.String),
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
  externalId: Schema.optional(Schema.String),
  fileUploadId: Schema.optional(Schema.String),
  gate: Schema.optional(Schema.NullOr(Schema.String)),
  installId: Schema.optional(Schema.String),
  kind: Schema.optional(Schema.String),
  label: Schema.optional(Schema.String),
  messageId: Schema.optional(Schema.NullOr(Schema.String)),
  name: Schema.optional(Schema.String),
  number: Schema.optional(Schema.Number),
  segmentSeq: Schema.optional(Schema.NullOr(Schema.Number)),
  slug: Schema.optional(Schema.String),
  speakerName: Schema.optional(Schema.NullOr(Schema.String)),
  speakerProbable: Schema.optional(Schema.Boolean),
  startMs: Schema.optional(Schema.Number),
  storyId: Schema.optional(Schema.String),
  subtitle: Schema.optional(Schema.NullOr(Schema.String)),
  summary: Schema.optional(Schema.String),
  summaryKind: Schema.optional(Schema.NullOr(CallSummaryDocumentKindSchema)),
  summaryWithoutMarkdown: Schema.optional(Schema.String),
  teamId: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  threadText: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  titleWithoutMarkdown: Schema.optional(Schema.String),
  url: Schema.optional(Schema.String),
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

export interface HydrateAllSearchResultsOptions extends HydrateSearchResultsOptions {
  readonly appInstalls: ReadonlyArray<ReintersectSearchAppInstall>;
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
  const hydrateDirectMessages = makeDirectMessageResultHydrator(db);
  const hydrateMessages = makeMessageResultHydrator(db);
  const hydrateStories = makeStoryResultHydrator(db);

  return Effect.fn("ai.reintersectSearch.hydrate")(function* ({
    appInstalls,
    circles,
    hits,
    subject,
  }: HydrateAllSearchResultsOptions) {
    const [
      conversations,
      decisions,
      people,
      messagesById,
      filesById,
      importedMessagesById,
      callsById,
      directMessagesById,
      storiesById,
    ] = yield* Effect.all([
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
      hydrateMessages({ circles, hits, subject }),
      hydrateFiles({ circles, hits, subject }),
      hydrateImportedMessages({ circles, hits, subject }),
      hydrateCalls({ circles, hits, subject }),
      hydrateDirectMessages({ hits, subject }),
      hydrateStories({ hits, subject }),
    ]);

    const appObjectsById = appObjectResultsById({ appInstalls, hits });
    const circlesById = byId(circles);
    const conversationsById = byId(conversations);
    const decisionsById = byId(decisions);
    const peopleById = byId(people);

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
                    hit.titleWithoutMarkdown,
                    hit.betterTitle,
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
            Match.when("comments", () => HashMap.get(messagesById, hit.id)),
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
            Match.when("directMessages", () => HashMap.get(directMessagesById, hit.id)),
            Match.when("stories", () => HashMap.get(storiesById, hit.id)),
            Match.when("appObjects", () => HashMap.get(appObjectsById, hit.id)),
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
