import type { Prisma } from "@reintersect/database";
import type { LinksIndexDocument } from "@reintersect/effect/types";
import type { LinkSyncReference } from "#services/searchSync";
import { createHash } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { linkHostname, normalizeLinkUrl } from "@reintersect/effect/links";
import { type StoredWebPageContent, WebPages } from "@reintersect/effect/services";
import {
  AssetThumbnailSigningSecret,
  backendUrl,
  linkThumbnailPath,
  linkThumbnailToken,
} from "@reintersect/effect/utils";
import { Array, Config, Effect, HashSet, Option, Order, pipe, String } from "effect";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const LINK_DOCUMENT_ID_HASH_LENGTH = 32;
const EXCERPT_LENGTH = 600;
const BODY_READ_CONCURRENCY = 4;

const READABLE_OCCURRENCE_WHERE = {
  OR: [
    { sourceKind: { in: ["post", "reply"] } },
    { agentConversation: { is: { deletedAt: null } } },
    { sourceKind: "bookmark" },
  ],
} satisfies Prisma.ReferenceOccurrenceWhereInput;

const INDEXABLE_LINK_WHERE = {
  provider: "Web",
  syncedAt: { not: null },
  goneAt: null,
  webPage: { is: { status: "Ready" } },
  occurrences: { some: READABLE_OCCURRENCE_WHERE },
} satisfies Prisma.ConnectorResourceWhereInput;

const LINK_SEARCH_SELECT = {
  id: true,
  organizationId: true,
  externalRef: true,
  url: true,
  title: true,
  description: true,
  webPageId: true,
  webPage: {
    select: {
      id: true,
      normalizedUrl: true,
      finalUrl: true,
      canonicalUrl: true,
      title: true,
      description: true,
      siteName: true,
      publishedAt: true,
      seedPublishedAt: true,
      imageKey: true,
      favicon: { select: { id: true, iconKey: true } },
    },
  },
  occurrences: {
    where: READABLE_OCCURRENCE_WHERE,
    select: {
      sourceKind: true,
      authorMemberId: true,
      createdAt: true,
      post: { select: { teamId: true } },
      reply: { select: { teamId: true, post: { select: { teamId: true } } } },
      teamBookmark: { select: { teamId: true } },
      agentConversation: {
        select: {
          memberId: true,
          participants: { select: { memberId: true } },
          sharedWithCircles: { select: { teamId: true } },
          sharedWithMembers: { select: { memberId: true } },
        },
      },
    },
  },
} as const;

type LinkRecord = Prisma.ConnectorResourceGetPayload<{ select: typeof LINK_SEARCH_SELECT }>;

type LinkOccurrence = LinkRecord["occurrences"][number];

interface Readership {
  readonly memberIds: ReadonlyArray<string>;
  readonly circleIds: ReadonlyArray<string>;
  readonly sharedByMemberIds: ReadonlyArray<string>;
}

const appStage = Config.string("APP_STAGE").pipe(Config.withDefault("development"));

export const linkDocumentId = ({ externalRef, organizationId }: LinkSyncReference) =>
  `link_${createHash("sha256")
    .update(`${organizationId}:${externalRef}`)
    .digest("hex")
    .slice(0, LINK_DOCUMENT_ID_HASH_LENGTH)}`;

const makeThumbnailUrl = Effect.fn("meilisearch.makeLinkThumbnailUrl")(function* () {
  if ((yield* appStage) !== "production") {
    return (_webPageId: string, _imageKey: string | null) => undefined;
  }

  const secret = yield* AssetThumbnailSigningSecret;
  const base = backendUrl.replace(/\/+$/u, "");

  return (webPageId: string, imageKey: string | null) =>
    imageKey === null
      ? undefined
      : `${base}${linkThumbnailPath(webPageId, linkThumbnailToken({ secret, webPageId }))}`;
}, Effect.orDie);

const readershipOf = ({
  agentConversation,
  authorMemberId,
  post,
  reply,
  teamBookmark,
}: LinkOccurrence): Readership => {
  if (agentConversation !== null) {
    return {
      memberIds: [
        agentConversation.memberId,
        ...Array.map(agentConversation.participants, ({ memberId }) => memberId),
        ...Array.map(agentConversation.sharedWithMembers, ({ memberId }) => memberId),
      ],
      circleIds: Array.map(agentConversation.sharedWithCircles, ({ teamId }) => teamId),
      sharedByMemberIds: [],
    };
  }

  const author = Array.fromNullable(authorMemberId);

  if (teamBookmark !== null) {
    return {
      memberIds: author,
      circleIds: [teamBookmark.teamId],
      sharedByMemberIds: author,
    };
  }

  return {
    memberIds: author,
    circleIds: Array.fromNullable(post?.teamId ?? reply?.post?.teamId ?? reply?.teamId),
    sharedByMemberIds: author,
  };
};

const byCreatedAt = Order.mapInput(Order.number, ({ createdAt }: LinkOccurrence) =>
  createdAt.getTime(),
);

const toEpochSeconds = (value: Date) => Math.floor(value.getTime() / 1000);

const excerptOf = (body: Option.Option<StoredWebPageContent>, description: string) =>
  pipe(
    body,
    Option.map(({ summaryShort, text }) =>
      String.isNonEmpty(summaryShort.trim())
        ? summaryShort.trim()
        : text.replace(/\s+/gu, " ").trim().slice(0, EXCERPT_LENGTH).trim(),
    ),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => description),
  );

const summaryOf = (body: Option.Option<StoredWebPageContent>) =>
  pipe(
    body,
    Option.map(({ summaryText }) => summaryText.trim()),
    Option.filter(String.isNonEmpty),
  );

interface BuildLinkDocumentOptions {
  readonly record: LinkRecord;
  readonly body: Option.Option<StoredWebPageContent>;
  readonly thumbnailUrl: (webPageId: string, imageKey: string | null) => string | undefined;
}

const buildLinkDocument = ({ body, record, thumbnailUrl }: BuildLinkDocumentOptions) =>
  Option.all({
    page: Option.fromNullable(record.webPage),
    occurrences: Option.liftPredicate(
      Array.sort(record.occurrences, byCreatedAt),
      Array.isNonEmptyReadonlyArray<LinkOccurrence>,
    ),
  }).pipe(
    Option.map(({ occurrences, page }) => {
      const readership = Array.map(occurrences, readershipOf);
      const host = linkHostname(record.url);
      const title = page.title ?? (String.isNonEmpty(record.title) ? record.title : record.url);
      const description = page.description ?? record.description;
      const siteName = page.siteName ?? host;
      const excerpt = excerptOf(body, description);
      const publishedAt = Option.fromNullable(page.publishedAt ?? page.seedPublishedAt);
      const thumbnail = thumbnailUrl(page.id, page.imageKey);
      const favicon = Option.fromNullable(page.favicon).pipe(
        Option.flatMap((icon) =>
          Option.map(Option.fromNullable(icon.iconKey), (key) => ({
            faviconId: icon.id,
            faviconKey: key,
          })),
        ),
      );

      return {
        id: linkDocumentId(record),
        orgId: record.organizationId,
        externalRef: record.externalRef,
        connectorResourceId: record.id,
        webPageId: page.id,
        url: record.url,
        dedupeKey: normalizeLinkUrl(page.canonicalUrl ?? page.finalUrl ?? page.normalizedUrl),
        host,
        title,
        description,
        excerpt,
        siteName,
        memberIds: Array.dedupe(Array.flatMap(readership, ({ memberIds }) => memberIds)),
        circleIds: Array.dedupe(Array.flatMap(readership, ({ circleIds }) => circleIds)),
        sharedByMemberIds: Array.dedupe(
          Array.flatMap(readership, ({ sharedByMemberIds }) => sharedByMemberIds),
        ),
        firstSharedAt: toEpochSeconds(Array.headNonEmpty(occurrences).createdAt),
        lastSharedAt: toEpochSeconds(Array.lastNonEmpty(occurrences).createdAt),
        ...Option.getOrElse(favicon, () => ({})),
        ...Option.match(publishedAt, {
          onNone: () => ({}),
          onSome: (date) => ({ publishedAt: toEpochSeconds(date) }),
        }),
        embeddingText: pipe(
          [title, siteName, description, Option.getOrElse(summaryOf(body), () => excerpt)],
          Array.filter((part) => String.isNonEmpty(part.trim())),
          Array.dedupe,
          Array.match({ onEmpty: () => record.url, onNonEmpty: Array.join("\n\n") }),
        ),
        ...(thumbnail === undefined ? {} : { thumbnailUrl: thumbnail }),
      } satisfies LinksIndexDocument;
    }),
  );

const buildLinkDocuments = Effect.fn("meilisearch.buildLinkDocuments")(function* (
  records: ReadonlyArray<LinkRecord>,
) {
  const webPages = yield* WebPages;

  const thumbnailUrl = yield* makeThumbnailUrl();
  const documents = yield* Effect.forEach(
    records,
    (record) =>
      Effect.transposeMapOption(Option.fromNullable(record.webPageId), webPages.readContent).pipe(
        Effect.map((content) =>
          buildLinkDocument({
            body: Option.flatten(content),
            record,
            thumbnailUrl,
          }),
        ),
      ),
    { concurrency: BODY_READ_CONCURRENCY },
  );

  return Array.getSomes(documents);
});

export const loadLinkDocument = Effect.fn("meilisearch.loadLinkDocument")(function* ({
  externalRef,
  organizationId,
}: LinkSyncReference) {
  const db = yield* PrismaService;

  const record = yield* db.connectorResource.findFirst({
    select: LINK_SEARCH_SELECT,
    where: { ...INDEXABLE_LINK_WHERE, externalRef, organizationId },
  });

  return Array.head(yield* buildLinkDocuments(Array.fromNullable(record)));
});

export const loadLinkDocumentsPage = Effect.fn("meilisearch.loadLinkDocumentsPage")(function* (
  cursor: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const records = yield* db.connectorResource.findMany({
    select: LINK_SEARCH_SELECT,
    orderBy: { id: "asc" },
    take: REINDEX_PAGE_SIZE,
    where: { ...getReindexWhere(cursor), ...INDEXABLE_LINK_WHERE },
  });

  return {
    documents: yield* buildLinkDocuments(records),
    nextCursor: getNextReindexCursor(records),
    skipped: [],
  };
});

export const loadLiveLinkDocumentIds = Effect.fn("meilisearch.loadLiveLinkDocumentIds")(
  function* () {
    const db = yield* PrismaService;

    const records = yield* db.connectorResource.findMany({
      select: { externalRef: true, organizationId: true },
      where: INDEXABLE_LINK_WHERE,
    });

    return HashSet.fromIterable(Array.map(records, linkDocumentId));
  },
);
