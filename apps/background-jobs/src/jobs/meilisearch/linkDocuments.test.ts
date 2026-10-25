import { createHash } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { WebPages } from "@reintersect/effect/services";
import { backendUrl, linkThumbnailPath, linkThumbnailToken } from "@reintersect/effect/utils";
import { ConfigProvider, Effect, HashSet, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import {
  linkDocumentId,
  loadLinkDocument,
  loadLinkDocumentsPage,
  loadLiveLinkDocumentIds,
} from "./linkDocuments";

const FIRST_SHARED_AT = new Date("2026-09-20T10:00:00.000Z");
const LAST_SHARED_AT = new Date("2026-09-22T10:00:00.000Z");
const PUBLISHED_AT = new Date("2026-09-01T00:00:00.000Z");
const THUMBNAIL_SECRET = "thumbnail-secret";
const EXTERNAL_REF = "web:example.com/launch";
const REFERENCE = { externalRef: EXTERNAL_REF, organizationId: "org-1" };

const occurrence = (overrides: Record<string, unknown>) => ({
  agentConversation: null,
  authorMemberId: null,
  createdAt: FIRST_SHARED_AT,
  post: null,
  reply: null,
  sourceKind: "post",
  teamBookmark: null,
  ...overrides,
});

const POST_OCCURRENCE = occurrence({
  authorMemberId: "member-poster",
  post: { teamId: "team-post" },
});
const REPLY_OCCURRENCE = occurrence({
  authorMemberId: "member-replier",
  createdAt: LAST_SHARED_AT,
  post: { teamId: "team-post" },
  reply: { teamId: "team-post", post: { teamId: "team-post" } },
  sourceKind: "reply",
});
const AGENT_OCCURRENCE = occurrence({
  agentConversation: {
    memberId: "member-owner",
    participants: [{ memberId: "member-participant" }],
    sharedWithCircles: [{ teamId: "team-shared" }],
    sharedWithMembers: [{ memberId: "member-reader" }],
  },
  authorMemberId: "member-owner",
  sourceKind: "agent_message",
});

const BOOKMARK_OCCURRENCE = occurrence({
  authorMemberId: "member-bookmarker",
  sourceKind: "bookmark",
  teamBookmark: { teamId: "team-bookmark" },
});
const ORPHANED_BOOKMARK_OCCURRENCE = occurrence({
  sourceKind: "bookmark",
  teamBookmark: { teamId: "team-orphaned-bookmark" },
});

const record = (overrides: Record<string, unknown> = {}) => ({
  description: "Resource description",
  externalRef: EXTERNAL_REF,
  id: "resource-1",
  occurrences: [
    REPLY_OCCURRENCE,
    POST_OCCURRENCE,
    AGENT_OCCURRENCE,
    BOOKMARK_OCCURRENCE,
    ORPHANED_BOOKMARK_OCCURRENCE,
  ],
  organizationId: "org-1",
  title: "Resource title",
  url: "https://www.example.com/launch",
  webPage: {
    canonicalUrl: null,
    description: "How the launch went.",
    finalUrl: "https://example.com/launch",
    id: "page-1",
    normalizedUrl: "https://www.example.com/launch",
    imageKey: "web/images/page-1.jpg",
    publishedAt: PUBLISHED_AT,
    seedPublishedAt: null,
    siteName: "Example",
    title: "Launch notes",
    favicon: { id: "favicon-1", iconKey: "web/favicons/favicon-1/abc123" },
  },
  webPageId: "page-1",
  ...overrides,
});

interface PrismaStubOptions {
  readonly found?: unknown;
  readonly rows?: ReadonlyArray<unknown>;
  readonly body?: string | null;
  readonly summaryShort?: string;
  readonly summaryText?: string;
}

const makeLayer = ({
  body = null,
  found = null,
  rows = [],
  summaryShort = "",
  summaryText = "",
}: PrismaStubOptions) => {
  const findFirst = vi.fn(() => Effect.succeed(found));
  const findMany = vi.fn(() => Effect.succeed(rows));
  const prisma = Layer.succeed(PrismaService, {
    connectorResource: { findFirst, findMany },
    webPageContent: {
      findUnique: vi.fn(() =>
        Effect.succeed(
          body === null
            ? null
            : {
                source: "readability",
                text: body,
                truncated: false,
                version: 1,
                summaryShort,
                summaryText,
              },
        ),
      ),
    },
  } as never);

  return {
    findFirst,
    findMany,
    layer: Layer.merge(prisma, WebPages.Default.pipe(Layer.provide(prisma))),
  };
};

const inProduction = Effect.withConfigProvider(
  ConfigProvider.fromMap(
    new Map([
      ["APP_STAGE", "production"],
      ["ASSET_THUMBNAIL_SIGNING_SECRET", THUMBNAIL_SECRET],
    ]),
  ),
);

const inDevelopment = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

describe("linkDocumentId", () => {
  it("hashes the workspace and reference into a stable prefixed id", () => {
    const hash = createHash("sha256").update(`org-1:${EXTERNAL_REF}`).digest("hex").slice(0, 32);

    expect(linkDocumentId(REFERENCE)).toBe(`link_${hash}`);
    expect(linkDocumentId(REFERENCE)).toMatch(/^link_[0-9a-f]{32}$/u);
    expect(linkDocumentId({ ...REFERENCE, organizationId: "org-2" })).not.toBe(
      linkDocumentId(REFERENCE),
    );
  });
});

describe("loadLinkDocument", () => {
  it.effect("collects readership from post, reply, agent and bookmark occurrences", () => {
    const { layer } = makeLayer({
      body: "  The launch   went well.\nEveryone shipped. ",
      found: record(),
    });

    return Effect.gen(function* () {
      const document = yield* loadLinkDocument(REFERENCE);

      expect(Option.getOrThrow(document)).toEqual({
        id: linkDocumentId(REFERENCE),
        orgId: "org-1",
        externalRef: EXTERNAL_REF,
        connectorResourceId: "resource-1",
        webPageId: "page-1",
        url: "https://www.example.com/launch",
        dedupeKey: "https://example.com/launch",
        host: "example.com",
        title: "Launch notes",
        description: "How the launch went.",
        excerpt: "The launch went well. Everyone shipped.",
        siteName: "Example",
        memberIds: [
          "member-poster",
          "member-owner",
          "member-participant",
          "member-reader",
          "member-bookmarker",
          "member-replier",
        ],
        circleIds: ["team-post", "team-shared", "team-bookmark", "team-orphaned-bookmark"],
        sharedByMemberIds: ["member-poster", "member-bookmarker", "member-replier"],
        firstSharedAt: Math.floor(FIRST_SHARED_AT.getTime() / 1000),
        lastSharedAt: Math.floor(LAST_SHARED_AT.getTime() / 1000),
        publishedAt: Math.floor(PUBLISHED_AT.getTime() / 1000),
        faviconId: "favicon-1",
        faviconKey: "web/favicons/favicon-1/abc123",
        embeddingText:
          "Launch notes\n\nExample\n\nHow the launch went.\n\nThe launch went well. Everyone shipped.",
      });
    }).pipe(inDevelopment, Effect.provide(layer));
  });

  it.effect("embeds the page summary and shows its short summary once they exist", () => {
    const { layer } = makeLayer({
      body: "The launch went well. Everyone shipped.",
      found: record(),
      summaryShort: "Launch retrospective.",
      summaryText: "A retrospective of the launch, which shipped on time.",
    });

    return Effect.gen(function* () {
      const document = Option.getOrThrow(yield* loadLinkDocument(REFERENCE));

      expect(document.excerpt).toBe("Launch retrospective.");
      expect(document.embeddingText).toBe(
        "Launch notes\n\nExample\n\nHow the launch went.\n\nA retrospective of the launch, which shipped on time.",
      );
    }).pipe(inDevelopment, Effect.provide(layer));
  });

  it.effect("embeds the url when the page has no title, site name, or description", () => {
    const { layer } = makeLayer({
      found: record({
        description: "",
        webPage: { ...record().webPage, description: "", siteName: "  ", title: "" },
      }),
    });

    return Effect.gen(function* () {
      const document = Option.getOrThrow(yield* loadLinkDocument(REFERENCE));

      expect(document.embeddingText).toBe("https://www.example.com/launch");
    }).pipe(inDevelopment, Effect.provide(layer));
  });

  it.effect(
    "keys duplicates on the canonical url, then the final url, then the normalized one",
    () => {
      const canonical = makeLayer({
        found: record({
          webPage: {
            ...record().webPage,
            canonicalUrl: "https://Example.com/launch?utm_source=newsletter&page=2#top",
          },
        }),
      });
      const uncrawled = makeLayer({
        found: record({ webPage: { ...record().webPage, finalUrl: null } }),
      });

      return Effect.gen(function* () {
        const byCanonical = Option.getOrThrow(
          yield* loadLinkDocument(REFERENCE).pipe(Effect.provide(canonical.layer)),
        );
        const byNormalized = Option.getOrThrow(
          yield* loadLinkDocument(REFERENCE).pipe(Effect.provide(uncrawled.layer)),
        );

        expect(byCanonical.dedupeKey).toBe("https://example.com/launch?page=2");
        expect(byNormalized.dedupeKey).toBe("https://www.example.com/launch");
      }).pipe(inDevelopment);
    },
  );

  it.effect("leaves the favicon out until the host icon is stored", () => {
    const { layer } = makeLayer({
      found: record({
        webPage: { ...record().webPage, favicon: { id: "favicon-1", iconKey: null } },
      }),
    });

    return Effect.gen(function* () {
      const document = Option.getOrThrow(yield* loadLinkDocument(REFERENCE));

      expect(document).not.toHaveProperty("faviconId");
      expect(document).not.toHaveProperty("faviconKey");
    }).pipe(inDevelopment, Effect.provide(layer));
  });

  it.effect("signs the thumbnail in production only when the page has an image", () => {
    const { layer } = makeLayer({ found: record() });

    return Effect.gen(function* () {
      const document = Option.getOrThrow(yield* loadLinkDocument(REFERENCE));
      const token = linkThumbnailToken({
        secret: Redacted.make(THUMBNAIL_SECRET),
        webPageId: "page-1",
      });

      expect(document.thumbnailUrl).toBe(
        `${backendUrl.replace(/\/+$/u, "")}${linkThumbnailPath("page-1", token)}`,
      );
      expect(document.excerpt).toBe("How the launch went.");
    }).pipe(inProduction, Effect.provide(layer));
  });

  it.effect("omits the thumbnail outside production and for pages without an image", () =>
    Effect.gen(function* () {
      const development = yield* loadLinkDocument(REFERENCE).pipe(
        inDevelopment,
        Effect.provide(makeLayer({ found: record() }).layer),
      );
      const imageless = yield* loadLinkDocument(REFERENCE).pipe(
        inProduction,
        Effect.provide(
          makeLayer({
            found: record({ webPage: { ...record().webPage, imageKey: null } }),
          }).layer,
        ),
      );

      expect(Option.getOrThrow(development)).not.toHaveProperty("thumbnailUrl");
      expect(Option.getOrThrow(imageless)).not.toHaveProperty("thumbnailUrl");
    }),
  );

  it.effect("keeps only the circle of a bookmark whose adder was removed", () => {
    const { layer } = makeLayer({ found: record({ occurrences: [ORPHANED_BOOKMARK_OCCURRENCE] }) });

    return Effect.gen(function* () {
      const document = Option.getOrThrow(yield* loadLinkDocument(REFERENCE));

      expect(document.circleIds).toEqual(["team-orphaned-bookmark"]);
      expect(document.memberIds).toEqual([]);
      expect(document.sharedByMemberIds).toEqual([]);
    }).pipe(inDevelopment, Effect.provide(layer));
  });

  it.effect("drops the record when no readable occurrence remains", () => {
    const { layer } = makeLayer({ found: record({ occurrences: [] }) });

    return Effect.gen(function* () {
      expect(yield* loadLinkDocument(REFERENCE)).toEqual(Option.none());
    }).pipe(inDevelopment, Effect.provide(layer));
  });

  it.effect("only reads ready, synced, present web records with a readable occurrence", () => {
    const { findFirst, layer } = makeLayer({ found: null });

    return Effect.gen(function* () {
      expect(yield* loadLinkDocument(REFERENCE)).toEqual(Option.none());
      expect(findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            externalRef: EXTERNAL_REF,
            goneAt: null,
            occurrences: {
              some: {
                OR: [
                  { sourceKind: { in: ["post", "reply"] } },
                  { agentConversation: { is: { deletedAt: null } } },
                  { sourceKind: "bookmark" },
                ],
              },
            },
            organizationId: "org-1",
            provider: "Web",
            syncedAt: { not: null },
            webPage: { is: { status: "Ready" } },
          },
        }),
      );
    }).pipe(inDevelopment, Effect.provide(layer));
  });
});

describe("reindex pages", () => {
  it.effect("builds a page and reports the live document ids", () => {
    const { layer } = makeLayer({ rows: [record(), record({ occurrences: [] })] });

    return Effect.gen(function* () {
      const page = yield* loadLinkDocumentsPage(Option.none());
      const live = yield* loadLiveLinkDocumentIds();

      expect(page.documents).toHaveLength(1);
      expect(page.nextCursor).toEqual(Option.none());
      expect(HashSet.has(live, linkDocumentId(REFERENCE))).toBe(true);
    }).pipe(inDevelopment, Effect.provide(layer));
  });
});
