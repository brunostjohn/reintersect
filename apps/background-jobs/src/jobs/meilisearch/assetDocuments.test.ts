import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { AiPrivacyMode, S3Service } from "@reintersect/effect/services";
import { AiObservabilityTestLayer } from "@reintersect/effect/test";
import { assetThumbnailToken, backendUrl } from "@reintersect/effect/utils";
import { ConfigProvider, Effect, FiberRef, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { DERIVATION_REVISIONS } from "#assets/deriveAsset";
import { DocumentSummaryScheduler } from "#services/documentSummaryScheduling";
import {
  loadAssetDocument,
  loadAssetDocumentsPage,
  loadLiveAssetDocumentIds,
} from "./assetDocuments";

const mocks = vi.hoisted(() => ({ deriveAsset: vi.fn() }));

vi.mock("#assets/deriveAsset", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#assets/deriveAsset")>()),
  deriveAsset: mocks.deriveAsset,
}));

const CREATED_AT = new Date("2026-09-20T10:00:00.000Z");
const THUMBNAIL_SECRET = "thumbnail-secret";

const derivative = (fileUploadId: string, thumbnailKey: string | null) => ({
  caption: "A bar chart of weekly signups.",
  createdAt: CREATED_AT,
  derivationRevision: 1,
  derivedAt: CREATED_AT,
  embeddingText: "chart.png. A bar chart of weekly signups.",
  extractedText: "",
  fileUploadId,
  ocrText: "Signups",
  thumbnailKey,
  updatedAt: CREATED_AT,
});

const conversation = (
  deletedAt: Date | null,
  sharedWithMembers: ReadonlyArray<{ readonly memberId: string }> = [{ memberId: "member-shared" }],
) => ({
  deletedAt,
  id: "conversation-1",
  memberId: "member-owner",
  organizationId: "org-1",
  sharedWithCircles: [{ teamId: "team-shared" }],
  sharedWithMembers,
});

const upload = (overrides: { readonly id: string } & Record<string, unknown>) => ({
  agentConversationAttachment: null,
  bucket: "aphrodite",
  createdAt: CREATED_AT,
  derivative: null,
  fileName: "chart.png",
  fileSize: 2048,
  locationId: null,
  member: { organizationId: "org-1" },
  memberId: "member-author",
  mimeType: "image/png",
  objectUrl: "org-1/chart.png",
  status: "Uploaded",
  transformRevision: 0,
  transformStatus: null,
  uploadLocation: null,
  width: null,
  videoAsset: null,
  ...overrides,
});

const POST_UPLOAD = upload({
  derivative: derivative("file-post", "org-1/thumbs/file-post.jpg"),
  id: "file-post",
  locationId: "post-1",
  uploadLocation: "Post",
});
const REPLY_UPLOAD = upload({
  fileName: "brief.pdf",
  id: "file-reply",
  locationId: "comment-1",
  mimeType: "application/pdf",
  uploadLocation: "Comment",
});
const AGENT_UPLOAD = upload({
  agentConversationAttachment: {
    assistantMessage: null,
    userMessage: { conversation: conversation(null) },
  },
  fileName: "notes.md",
  id: "file-agent",
  mimeType: "text/markdown",
  uploadLocation: "Message",
});
const DELETED_CONVERSATION_UPLOAD = upload({
  agentConversationAttachment: {
    assistantMessage: { conversation: conversation(CREATED_AT) },
    userMessage: null,
  },
  id: "file-deleted-conversation",
  uploadLocation: "Message",
});
const ORPHANED_POST_UPLOAD = upload({
  id: "file-orphan",
  locationId: "post-missing",
  uploadLocation: "Post",
});

const VIDEO_UPLOAD = upload({
  derivative: derivative("file-video", null),
  fileName: "demo.mp4",
  id: "file-video",
  locationId: "post-1",
  mimeType: "video/mp4",
  uploadLocation: "Post",
  videoAsset: { durationMs: 42_000 },
});

const UPLOADS = [
  POST_UPLOAD,
  REPLY_UPLOAD,
  AGENT_UPLOAD,
  DELETED_CONVERSATION_UPLOAD,
  ORPHANED_POST_UPLOAD,
];

const PrismaLayer = Layer.succeed(PrismaService, {
  fileUpload: { findMany: vi.fn(() => Effect.succeed(UPLOADS)) },
  teamMessageBoardPost: {
    findMany: vi.fn(() =>
      Effect.succeed([{ id: "post-1", team: { orgId: "org-1" }, teamId: "team-1" }]),
    ),
  },
  teamMessageBoardPostComment: {
    findMany: vi.fn(() =>
      Effect.succeed([
        {
          id: "comment-1",
          post: { id: "post-2", team: { orgId: "org-1" }, teamId: "team-2" },
        },
      ]),
    ),
  },
} as never);

const TRANSFORMED_PDF_UPLOAD = upload({
  derivative: { ...derivative("file-pdf", null), derivationRevision: DERIVATION_REVISIONS.pdf },
  fileName: "brief.pdf",
  id: "file-pdf",
  locationId: "post-1",
  mimeType: "application/pdf",
  transformRevision: LADDER_REVISION,
  transformStatus: "Completed",
  uploadLocation: "Post",
  width: 1700,
});
const STALE_PDF_UPLOAD = upload({
  derivative: derivative("file-stale-pdf", null),
  fileName: "old.pdf",
  id: "file-stale-pdf",
  locationId: "post-1",
  mimeType: "application/pdf",
  uploadLocation: "Post",
});

const ThumbnailPrismaLayer = Layer.succeed(PrismaService, {
  fileUpload: {
    findMany: vi.fn(() => Effect.succeed([POST_UPLOAD, TRANSFORMED_PDF_UPLOAD, STALE_PDF_UPLOAD])),
  },
  teamMessageBoardPost: {
    findMany: vi.fn(() =>
      Effect.succeed([{ id: "post-1", team: { orgId: "org-1" }, teamId: "team-1" }]),
    ),
  },
  teamMessageBoardPostComment: { findMany: vi.fn(() => Effect.succeed([])) },
} as never);

const thumbnailUrlOf = (fileUploadId: string) =>
  `${backendUrl}/asset/thumb/${fileUploadId}/${assetThumbnailToken({
    fileUploadId,
    secret: Redacted.make(THUMBNAIL_SECRET),
  })}`;

const videoPrismaLayer = (fileUpload: object) =>
  Layer.succeed(PrismaService, {
    fileUpload,
    teamMessageBoardPost: {
      findFirst: vi.fn(() => Effect.succeed(null)),
      findMany: vi.fn(() =>
        Effect.succeed([{ id: "post-1", team: { orgId: "org-1" }, teamId: "team-1" }]),
      ),
    },
    teamMessageBoardPostComment: {
      findFirst: vi.fn(() => Effect.succeed(null)),
      findMany: vi.fn(() => Effect.succeed([])),
    },
  } as never);

const withoutThumbnailBase = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

const withThumbnailBase = Effect.withConfigProvider(
  ConfigProvider.fromMap(
    new Map([
      ["APP_STAGE", "production"],
      ["ASSET_THUMBNAIL_SIGNING_SECRET", THUMBNAIL_SECRET],
    ]),
  ),
);

describe("loadAssetDocumentsPage", () => {
  it.effect("maps live post, reply, and agent conversation uploads", () =>
    Effect.gen(function* () {
      const page = yield* loadAssetDocumentsPage(Option.none());
      const [post, reply, agent] = page.documents;

      expect(page.documents).toHaveLength(3);
      expect(post).toEqual({
        authorMemberId: "member-author",
        caption: "A bar chart of weekly signups.",
        createdAt: Math.floor(CREATED_AT.getTime() / 1000),
        embeddingText: "chart.png. A bar chart of weekly signups.",
        extractedText: "",
        fileName: "chart.png",
        fileSize: 2048,
        id: "file-post",
        kind: "image",
        mimeType: "image/png",
        ocrText: "Signups",
        orgId: "org-1",
        postId: "post-1",
        sharedWithCircles: [],
        sharedWithMembers: [],
        source: "post",
        teamId: "team-1",
      });
      expect(reply).toMatchObject({
        caption: "",
        commentId: "comment-1",
        embeddingText: "brief.pdf",
        kind: "pdf",
        postId: "post-2",
        sharedWithCircles: [],
        sharedWithMembers: [],
        source: "reply",
        teamId: "team-2",
      });
      expect(reply).not.toHaveProperty("ownerMemberId");
      expect(agent).toMatchObject({
        conversationId: "conversation-1",
        kind: "text",
        orgId: "org-1",
        ownerMemberId: "member-owner",
        sharedWithCircles: ["team-shared"],
        sharedWithMembers: ["member-shared"],
        source: "agent_conversation",
      });
      expect(agent).not.toHaveProperty("teamId");
      expect(page.underived).toEqual(["file-reply", "file-agent"]);
      expect(page.unsummarized).toEqual([]);
      expect(page.skipped).toEqual([]);
      expect(Option.isNone(page.nextCursor)).toBe(true);
    }).pipe(Effect.provide(PrismaLayer), withoutThumbnailBase),
  );

  it.effect("signs a thumbnail URL only when a public base URL is configured", () =>
    Effect.gen(function* () {
      const page = yield* loadAssetDocumentsPage(Option.none());
      const token = assetThumbnailToken({
        fileUploadId: "file-post",
        secret: Redacted.make(THUMBNAIL_SECRET),
      });

      expect(page.documents[0]?.thumbnailUrl).toBe(`${backendUrl}/asset/thumb/file-post/${token}`);
      expect(page.documents[1]).not.toHaveProperty("thumbnailUrl");
    }).pipe(Effect.provide(PrismaLayer), withThumbnailBase),
  );

  it.effect("signs a thumbnail URL for a PDF whose transform completed in production", () =>
    Effect.gen(function* () {
      const page = yield* loadAssetDocumentsPage(Option.none());
      const [image, pdf, stale] = page.documents;

      expect(image?.thumbnailUrl).toBe(thumbnailUrlOf("file-post"));
      expect(pdf).toMatchObject({ kind: "pdf", thumbnailUrl: thumbnailUrlOf("file-pdf") });
      expect(stale).not.toHaveProperty("thumbnailUrl");
    }).pipe(Effect.provide(ThumbnailPrismaLayer), withThumbnailBase),
  );

  it.effect("leaves PDF thumbnails out outside production", () =>
    Effect.gen(function* () {
      const page = yield* loadAssetDocumentsPage(Option.none());

      expect(page.documents.map((document) => document.thumbnailUrl)).toEqual([
        undefined,
        undefined,
        undefined,
      ]);
    }).pipe(Effect.provide(ThumbnailPrismaLayer), withoutThumbnailBase),
  );

  it.effect("marks a PDF at an older per-kind revision as underived but keeps the image", () =>
    Effect.gen(function* () {
      const page = yield* loadAssetDocumentsPage(Option.none());

      expect(page.underived).toEqual(["file-stale-pdf"]);
    }).pipe(Effect.provide(ThumbnailPrismaLayer), withoutThumbnailBase),
  );

  it.effect("lists derived documents with parts whose summary is behind the derivation", () =>
    Effect.gen(function* () {
      const summarizedPdf = upload({
        derivative: {
          ...derivative("file-summarized", null),
          derivationRevision: DERIVATION_REVISIONS.pdf,
          partCount: 3,
          summarizedRevision: DERIVATION_REVISIONS.pdf,
        },
        id: "file-summarized",
        locationId: "post-1",
        mimeType: "application/pdf",
        uploadLocation: "Post",
      });
      const behindPdf = upload({
        derivative: {
          ...derivative("file-behind", null),
          derivationRevision: DERIVATION_REVISIONS.pdf,
          partCount: 3,
          summarizedRevision: 0,
        },
        id: "file-behind",
        locationId: "post-1",
        mimeType: "application/pdf",
        uploadLocation: "Post",
      });
      const layer = Layer.succeed(PrismaService, {
        fileUpload: {
          findMany: vi.fn(() => Effect.succeed([behindPdf, summarizedPdf, STALE_PDF_UPLOAD])),
        },
        teamMessageBoardPost: {
          findMany: vi.fn(() =>
            Effect.succeed([{ id: "post-1", team: { orgId: "org-1" }, teamId: "team-1" }]),
          ),
        },
        teamMessageBoardPostComment: { findMany: vi.fn(() => Effect.succeed([])) },
      } as never);

      const page = yield* loadAssetDocumentsPage(Option.none()).pipe(Effect.provide(layer));

      expect(page.unsummarized).toEqual([
        { derivationRevision: DERIVATION_REVISIONS.pdf, fileUploadId: "file-behind" },
      ]);
    }).pipe(withoutThumbnailBase),
  );

  it.effect("carries a video's duration into its document", () =>
    Effect.gen(function* () {
      const page = yield* loadAssetDocumentsPage(Option.none());

      expect(page.documents).toEqual([
        expect.objectContaining({ durationMs: 42_000, id: "file-video", kind: "video" }),
      ]);
    }).pipe(
      Effect.provide(videoPrismaLayer({ findMany: vi.fn(() => Effect.succeed([VIDEO_UPLOAD])) })),
      withoutThumbnailBase,
    ),
  );
});

describe("loadLiveAssetDocumentIds", () => {
  it.effect("keeps uploads whose post, reply, or conversation still exists", () =>
    Effect.gen(function* () {
      const ids = yield* loadLiveAssetDocumentIds(UPLOADS.map(({ id }) => id));

      expect(ids).toEqual(["file-post", "file-reply", "file-agent"]);
    }).pipe(Effect.provide(PrismaLayer)),
  );
});

const makeDerivationLayer = (findUnique: unknown) =>
  Layer.mergeAll(
    AiObservabilityTestLayer,
    Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
    Layer.succeed(DocumentSummaryScheduler, { scheduleSummary: () => Effect.void }),
    Layer.succeed(S3Service, {} as never),
    Layer.succeed(PrismaService, {
      fileUpload: { findUnique },
      teamMessageBoardPost: { findMany: vi.fn(() => Effect.succeed([])) },
      teamMessageBoardPostComment: { findMany: vi.fn(() => Effect.succeed([])) },
    } as never),
  );

describe("loadAssetDocument", () => {
  it.effect(
    "reads the upload's sharing after derivation so a revoked share is never indexed",
    () => {
      const revoked = {
        ...AGENT_UPLOAD,
        agentConversationAttachment: {
          assistantMessage: null,
          userMessage: { conversation: conversation(null, []) },
        },
      };
      const findUnique = vi
        .fn()
        .mockReturnValueOnce(Effect.succeed(AGENT_UPLOAD))
        .mockReturnValueOnce(Effect.succeed(revoked));

      mocks.deriveAsset.mockReturnValueOnce(Effect.succeed(derivative("file-agent", null)));

      return Effect.gen(function* () {
        const document = yield* loadAssetDocument("file-agent");

        expect(mocks.deriveAsset).toHaveBeenCalledWith(AGENT_UPLOAD);
        expect(findUnique.mock.invocationCallOrder[1]).toBeGreaterThan(
          mocks.deriveAsset.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
        );
        expect(Option.getOrThrow(document)).toMatchObject({
          caption: "A bar chart of weekly signups.",
          conversationId: "conversation-1",
          sharedWithCircles: ["team-shared"],
          sharedWithMembers: [],
        });
      }).pipe(Effect.provide(makeDerivationLayer(findUnique)), withoutThumbnailBase);
    },
  );

  it.effect("passes the video duration of the upload read after derivation", () => {
    const findUnique = vi.fn(() => Effect.succeed(VIDEO_UPLOAD));

    mocks.deriveAsset.mockReturnValueOnce(Effect.succeed(derivative("file-video", null)));

    return Effect.gen(function* () {
      const document = yield* loadAssetDocument("file-video");

      expect(Option.getOrThrow(document)).toMatchObject({ durationMs: 42_000, kind: "video" });
    }).pipe(
      Effect.provide(
        Layer.mergeAll(makeDerivationLayer(findUnique), videoPrismaLayer({ findUnique })),
      ),
      withoutThumbnailBase,
    );
  });

  it.effect("skips indexing when the upload stops being live during derivation", () => {
    const findUnique = vi
      .fn()
      .mockReturnValueOnce(Effect.succeed(AGENT_UPLOAD))
      .mockReturnValueOnce(Effect.succeed(DELETED_CONVERSATION_UPLOAD));

    mocks.deriveAsset.mockReturnValueOnce(Effect.succeed(derivative("file-agent", null)));

    return Effect.gen(function* () {
      expect(Option.isNone(yield* loadAssetDocument("file-agent"))).toBe(true);
    }).pipe(Effect.provide(makeDerivationLayer(findUnique)), withoutThumbnailBase);
  });
});

const CHAT_UPLOAD = upload({
  id: "file-chat",
  locationId: "comment-chat",
  uploadLocation: "Comment",
});

const STRANDED_UPLOAD = upload({
  id: "file-stranded",
  locationId: "comment-stranded",
  uploadLocation: "Comment",
});

const CHAT_COMMENTS = [
  {
    id: "comment-chat",
    post: null,
    repliesToId: null,
    team: { orgId: "org-1" },
    teamId: "team-chat",
  },
  { id: "comment-stranded", post: null, repliesToId: null, team: null, teamId: null },
];

interface ChatPrismaOptions {
  readonly fileUpload: object;
  readonly discord?: boolean;
}

const chatPrismaLayer = ({ fileUpload, discord = false }: ChatPrismaOptions) =>
  Layer.succeed(PrismaService, {
    fileUpload,
    teamMessageBoardPost: { findMany: vi.fn(() => Effect.succeed([])) },
    teamMessageBoardPostComment: {
      findFirst: vi.fn(() => Effect.succeed(discord ? { id: "comment-chat" } : null)),
      findMany: vi.fn(() => Effect.succeed(CHAT_COMMENTS)),
    },
  } as never);

describe("uploads on a chat message that isn't filed yet", () => {
  it.effect("locate through the message's own circle and wait to be derived", () =>
    Effect.gen(function* () {
      const page = yield* loadAssetDocumentsPage(Option.none());

      expect(page.documents).toEqual([
        expect.objectContaining({
          commentId: "comment-chat",
          id: "file-chat",
          orgId: "org-1",
          source: "reply",
          teamId: "team-chat",
        }),
      ]);
      expect(page.documents[0]).not.toHaveProperty("postId");
      expect(page.documents[0]).not.toHaveProperty("commentParentId");
      expect(page.underived).toEqual(["file-chat"]);
    }).pipe(
      Effect.provide(
        chatPrismaLayer({
          fileUpload: { findMany: vi.fn(() => Effect.succeed([CHAT_UPLOAD, STRANDED_UPLOAD])) },
        }),
      ),
      withoutThumbnailBase,
    ),
  );

  it.effect("are derived when their sync runs", () => {
    const findUnique = vi.fn(() => Effect.succeed(CHAT_UPLOAD));

    mocks.deriveAsset.mockReturnValueOnce(Effect.succeed(derivative("file-chat", null)));

    return Effect.gen(function* () {
      const document = yield* loadAssetDocument("file-chat");

      expect(mocks.deriveAsset).toHaveBeenCalledWith(CHAT_UPLOAD);
      expect(Option.getOrThrow(document)).toMatchObject({
        caption: "A bar chart of weekly signups.",
        commentId: "comment-chat",
        ocrText: "Signups",
        source: "reply",
        teamId: "team-chat",
      });
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          makeDerivationLayer(findUnique),
          chatPrismaLayer({ fileUpload: { findUnique } }),
        ),
      ),
      withoutThumbnailBase,
    );
  });

  it.effect("are derived in AI privacy mode only when the message came from Discord", () => {
    const findUnique = vi.fn(() => Effect.succeed(CHAT_UPLOAD));
    const privacy: boolean[] = [];
    const derivingSeesPrivacy = () =>
      FiberRef.get(AiPrivacyMode).pipe(
        Effect.map((on) => {
          privacy.push(on);

          return derivative("file-chat", null);
        }),
      );
    const layerFor = (discord: boolean) =>
      Layer.mergeAll(
        makeDerivationLayer(findUnique),
        chatPrismaLayer({ fileUpload: { findUnique }, discord }),
      );

    mocks.deriveAsset.mockImplementationOnce(derivingSeesPrivacy);
    mocks.deriveAsset.mockImplementationOnce(derivingSeesPrivacy);

    return Effect.gen(function* () {
      yield* loadAssetDocument("file-chat").pipe(Effect.provide(layerFor(true)));
      yield* loadAssetDocument("file-chat").pipe(Effect.provide(layerFor(false)));

      expect(privacy).toEqual([true, false]);
    }).pipe(withoutThumbnailBase);
  });

  it.effect("are left alone when the message has no circle", () => {
    const findUnique = vi.fn(() => Effect.succeed(STRANDED_UPLOAD));

    mocks.deriveAsset.mockClear();

    return Effect.gen(function* () {
      expect(Option.isNone(yield* loadAssetDocument("file-stranded"))).toBe(true);
      expect(mocks.deriveAsset).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          makeDerivationLayer(findUnique),
          chatPrismaLayer({ fileUpload: { findUnique } }),
        ),
      ),
      withoutThumbnailBase,
    );
  });
});
