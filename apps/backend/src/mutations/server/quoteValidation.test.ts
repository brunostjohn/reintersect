import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
  testPostId,
} from "@reintersect/database";
import {
  createTextAnchor,
  getBaseExtensions,
  getQuoteNodes,
  makeVideoQuoteNode,
  projectAnchorText,
  type QuoteSource,
  quoteClipboardAttributes,
  quoteContentBlocks,
  quoteNode,
  REI_CLIPBOARD_ORIGIN_MARKER,
  type TextAnchor,
} from "@reintersect/tiptap/isomorphic";
import { sanitizeSharedDocument, sanitizeViewerDocument } from "@reintersect/tiptap/server";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { Effect, Equal, Exit, HashMap, HashSet } from "effect";
import { createServerTestLayer, MockConfigProvider, runTransaction } from "#__test__/index";
import { seedHostCircle, seedHostConnection, seedReintersectPeer } from "#connect/testFixtures";
import { validateQuotes } from "#mutations/server/quoteValidation";

const SOURCE_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The quick brown fox jumps" }] }],
};

const tableCell = (text: string) => ({
  type: "tableCell",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const REVENUE_ROW = { type: "tableRow", content: [tableCell("Revenue"), tableCell("10")] };

const TABLE_SOURCE_BODY = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Numbers" }] },
    {
      type: "table",
      content: [{ type: "tableRow", content: [tableCell("Metric"), tableCell("Q1")] }, REVENUE_ROW],
    },
  ],
};

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const BROWN_FOX_ANCHOR = {
  exact: "brown fox",
  prefix: "The quick ",
  suffix: " jumps\n",
  start: 10,
};

const quotingDocument = (
  source: QuoteSource,
  quotedText: string,
  anchor: TextAnchor = BROWN_FOX_ANCHOR,
) => ({
  type: "doc",
  content: [
    quoteNode({
      source,
      anchor,
      content: [{ type: "paragraph", content: [{ type: "text", text: quotedText }] }],
    }),
    { type: "paragraph", content: [{ type: "text", text: "Agreed" }] },
  ],
});

const DRIFTED_BROWN_FOX_ANCHOR = {
  exact: "brown fox",
  prefix: "Retry uploads build The quick ",
  suffix: " jumps",
  start: 38,
};

const REPEATED_SOURCE_BODY = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "brown fox, or brown fox" }] }],
};

const CUE_TEXT = "We lose most people on the second screen.";

const videoQuotingDocument = (fileUploadId: string, text: string) => ({
  type: "doc",
  content: [
    makeVideoQuoteNode({ assetId: fileUploadId, timeMs: 42_000, label: "Demo", text }),
    { type: "paragraph", content: [{ type: "text", text: "Agreed" }] },
  ],
});

const seedTranscribedVideo = Effect.fn("seedTranscribedVideo")(function* (postId: string) {
  const db = yield* PrismaService;
  const fileUploadId = createId();

  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "demo.mp4",
      mimeType: "video/mp4",
      fileSize: 1024,
      memberId: BRUNO_MEMBER_ID,
      bucket: "mux",
      objectUrl: "mux/demo.mp4",
      status: "Uploaded",
      uploadLocation: "Post",
      locationId: postId,
    },
  });
  yield* db.videoAsset.create({
    data: { fileUploadId, orgId: REINTERSECT_ORG_ID, durationMs: 60_000, status: "Ready" },
  });
  yield* db.videoAssetTranscriptCue.create({
    data: { fileUploadId, seq: 0, startMs: 41_500, endMs: 44_000, text: CUE_TEXT },
  });

  return fileUploadId;
});

const unreadableVideoQuote = new InvalidArgumentException({
  argumentName: "content",
  message: "Quotes must reference a moment in a video you can read",
});

const unmatchedTranscript = new InvalidArgumentException({
  argumentName: "content",
  message: "Quoted text must match the transcript at that moment",
});

const validateWithPrisma = Effect.fn("validateWithPrisma")(function* (
  options: Parameters<typeof validateQuotes>[0],
) {
  const db = yield* PrismaService;

  return yield* runTransaction(
    validateQuotes(options).pipe(Effect.provideService(PrismaService, db)),
  );
});

const seedSourceBody = Effect.fn("seedSourceBody")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.update({
    where: { id: testPostId(0) },
    data: { content: SOURCE_BODY },
  });
});

type ConnectedQuoteKind = "post" | "reply" | "message";

interface SeedConnectedQuoteOptions {
  readonly teamId: string;
  readonly kind?: ConnectedQuoteKind;
  readonly content?: JSONContent;
}

const seedConnectedQuote = Effect.fn("seedConnectedQuote")(function* ({
  teamId,
  kind = "message",
  content = SOURCE_BODY,
}: SeedConnectedQuoteOptions) {
  const db = yield* PrismaService;

  const connectionId = yield* seedHostConnection(teamId);
  const originPeerId = yield* seedReintersectPeer(connectionId);
  const host = yield* db.teamConnectionPeer.findFirstOrThrow({
    where: { connectionId, role: "host" },
  });
  const post =
    kind === "message"
      ? null
      : yield* db.teamMessageBoardPost.create({
          data: { id: createId(), teamId, title: SOURCE_BODY, content, authorId: FABIA_MEMBER_ID },
        });
  const local =
    kind === "post" && post
      ? post
      : yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            teamId: kind === "message" ? teamId : null,
            postId: post?.id,
            content,
            authorId: FABIA_MEMBER_ID,
          },
        });
  const originRowId = createId();
  const object = yield* db.connectObject.create({
    data: {
      connectionId,
      originPeerId,
      originRowId,
      kind,
      replicas: {
        create: {
          peerId: host.id,
          ...(kind === "post" ? { postId: local.id } : { commentId: local.id }),
        },
      },
    },
  });

  return { objectId: object.id, originRowId, localId: local.id, connectionId };
});

const changedQuote = new InvalidArgumentException({
  argumentName: "content",
  message: "The quoted text has changed. Select it again.",
});

const unreadableQuote = new InvalidArgumentException({
  argumentName: "content",
  message: "Quotes must reference a conversation you can read",
});

describe("quoteValidation.validate", () => {
  it.effect.each(["post", "reply", "message"] as const)(
    "maps an external viewer %s source to its readable local mirror without trusting foreign ids",
    Effect.fn(
      function* (kind: ConnectedQuoteKind) {
        const db = yield* PrismaService;

        const mirror = yield* seedConnectedQuote({ teamId: FRENS_TEAM_ID, kind });
        const source = {
          kind: kind === "post" ? "post" : "reply",
          id: mirror.originRowId,
        } as const;
        const input = quotingDocument(source, "brown fox");
        const { content } = yield* validateWithPrisma({ content: input, ctx: BRUNO_CTX });

        expect(getQuoteNodes(content)[0]?.attrs?.source).toEqual({
          kind: source.kind,
          id: mirror.localId,
        });

        const forged = yield* validateWithPrisma({
          content: quotingDocument(source, "brown wolf"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(forged, Exit.fail(changedQuote))).toBe(true);

        yield* db.connectObject.update({
          where: { id: mirror.objectId },
          data: { retractedAt: new Date() },
        });

        const retracted = yield* validateWithPrisma({ content: input, ctx: BRUNO_CTX }).pipe(
          Effect.exit,
        );

        expect(Equal.equals(retracted, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses an external viewer quote when its local mirror is outside the sender's circle",
    Effect.fn(
      function* () {
        const mirror = yield* seedConnectedQuote({ teamId: FABIA_TEAM_ID });
        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: mirror.originRowId }, "brown fox"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect.each(["post", "reply", "message"] as const)(
    "maps a sibling %s replica id using only the readable local document",
    (kind) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const mirror = yield* seedConnectedQuote({ teamId: FRENS_TEAM_ID, kind });
        const siblingPeerId = yield* seedReintersectPeer(mirror.connectionId);
        const siblingTeamId = yield* seedHostCircle([], SANDBOX_ORG_ID);
        const siblingMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });

        yield* db.teamConnectionPeer.update({
          where: { id: siblingPeerId },
          data: { teamId: siblingTeamId },
        });

        const siblingContent = {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Foreign raw content" }] },
          ],
        };
        const sibling =
          kind === "post"
            ? yield* db.teamMessageBoardPost.create({
                data: {
                  teamId: siblingTeamId,
                  title: SOURCE_BODY,
                  content: siblingContent,
                  authorId: siblingMember.id,
                },
              })
            : yield* db.teamMessageBoardPostComment.create({
                data: {
                  teamId: siblingTeamId,
                  content: siblingContent,
                  authorId: siblingMember.id,
                },
              });

        yield* db.connectReplica.create({
          data: {
            objectId: mirror.objectId,
            peerId: siblingPeerId,
            ...(kind === "post" ? { postId: sibling.id } : { commentId: sibling.id }),
          },
        });

        const { content } = yield* validateWithPrisma({
          content: quotingDocument(
            { kind: kind === "post" ? "post" : "reply", id: sibling.id },
            "brown fox",
          ),
          ctx: BRUNO_CTX,
        });

        expect(sibling.id).not.toBe(mirror.originRowId);
        expect(getQuoteNodes(content)[0]?.attrs?.source).toEqual({
          kind: kind === "post" ? "post" : "reply",
          id: mirror.localId,
        });
      }).pipe(
        Effect.provide(createServerTestLayer({ seed: true })),
        Effect.withConfigProvider(MockConfigProvider),
      ),
  );

  it.effect.each(["removedLocally", "retracted"] as const)(
    "refuses an external viewer source whose local replica is %s",
    (state) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const mirror = yield* seedConnectedQuote({ teamId: FRENS_TEAM_ID });

        yield* db.connectReplica.update({
          where: { commentId: mirror.localId },
          data: { state },
        });

        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: mirror.originRowId }, "brown fox"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      }).pipe(
        Effect.provide(createServerTestLayer({ seed: true })),
        Effect.withConfigProvider(MockConfigProvider),
      ),
  );

  it.effect.each(["post", "reply", "message"] as const)(
    "normalizes a foreign %s mention to validated text without relaxing native embed checks",
    (kind) =>
      Effect.gen(function* () {
        const localMention = {
          type: "mention",
          attrs: { itemType: "person", id: createId(), text: "Fabia" },
        };
        const foreignMention = {
          ...localMention,
          attrs: { ...localMention.attrs, id: createId() },
          marks: [{ type: "bold" }],
        };
        const localContent = {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Ship with " },
                kind === "message" ? { type: "text", text: "@Fabia" } : localMention,
              ],
            },
          ],
        };
        const mirror = yield* seedConnectedQuote({
          teamId: FRENS_TEAM_ID,
          kind,
          content: localContent,
        });
        const source = {
          kind: kind === "post" ? "post" : "reply",
          id: mirror.originRowId,
        } as const;
        const anchor = createTextAnchor({
          text: projectAnchorText(localContent),
          start: 10,
          end: 16,
        });
        const selected = [{ type: "paragraph", content: [foreignMention] }];
        const input = { type: "doc", content: [quoteNode({ source, anchor, content: selected })] };
        const { content } = yield* validateWithPrisma({ content: input, ctx: BRUNO_CTX });
        const [normalized] = getQuoteNodes(content);

        expect(normalized?.attrs?.source).toEqual({ kind: source.kind, id: mirror.localId });
        expect(normalized?.content).toEqual([
          {
            type: "paragraph",
            content: [{ type: "text", text: "@Fabia", marks: [{ type: "bold" }] }],
          },
        ]);

        const native = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [
              quoteNode({ source: { ...source, id: mirror.localId }, anchor, content: selected }),
            ],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(native, Exit.fail(changedQuote))).toBe(true);

        const permitted = [
          {
            type: "paragraph",
            content: [kind === "message" ? { type: "text", text: "@Fabia" } : localMention],
          },
        ];
        const allowed = yield* validateWithPrisma({
          content: { type: "doc", content: [quoteNode({ source, anchor, content: permitted })] },
          ctx: BRUNO_CTX,
        });

        expect(getQuoteNodes(allowed.content)[0]?.content).toEqual(permitted);

        const forged = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [
              quoteNode({
                source,
                anchor,
                content: [
                  {
                    type: "paragraph",
                    content: [
                      { ...foreignMention, attrs: { ...foreignMention.attrs, text: "Bruno" } },
                    ],
                  },
                ],
              }),
            ],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(forged, Exit.fail(changedQuote))).toBe(true);
      }).pipe(
        Effect.provide(createServerTestLayer({ seed: true })),
        Effect.withConfigProvider(MockConfigProvider),
      ),
  );

  it.effect(
    "normalizes an unsupported foreign reference to text validated against the local mirror",
    Effect.fn(
      function* () {
        const reference = {
          type: "externalReference",
          attrs: {
            provider: "web",
            identifier: "https://example.com/guide",
            url: "https://example.com/guide",
            title: "Guide",
          },
        };
        const text = projectAnchorText(reference);
        const selected = [{ type: "paragraph", content: [{ type: "text", text }] }];
        const localContent = { type: "doc", content: selected };
        const mirror = yield* seedConnectedQuote({ teamId: FRENS_TEAM_ID, content: localContent });
        const anchor = createTextAnchor({
          text: projectAnchorText(localContent),
          start: 0,
          end: text.length,
        });
        const { content } = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [
              quoteNode({
                source: { kind: "reply", id: mirror.originRowId },
                anchor,
                content: [{ type: "paragraph", content: [reference] }],
              }),
            ],
          },
          ctx: BRUNO_CTX,
        });

        expect(text).not.toBe("");
        expect(getQuoteNodes(content)[0]?.content).toEqual(selected);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect.each(["direct", "mirror"] as const)(
    "validates %s viewer Message clipboard quotes without persisting generated viewer keys",
    Effect.fn(
      function* (mode: "direct" | "mirror") {
        const referenceAttrs = {
          provider: "reintersect",
          identifier: "message:message_1",
          url: "https://app.reintersect.com/circles/product#chat-message_1",
          title: "Cached message body must not enter anchors",
        };
        const native: JSONContent = {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "See ", marks: [{ type: "bold" }] },
                { type: "externalReference", attrs: referenceAttrs },
                { type: "text", text: " before deploying." },
              ],
            },
            { type: "referenceBlock", attrs: referenceAttrs },
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Guide",
                  marks: [{ type: "link", attrs: { href: "https://example.com/guide" } }],
                },
              ],
            },
          ],
        };
        const scope = {
          teamId: FRENS_TEAM_ID,
          sharedIds: HashSet.empty<string>(),
          calls: HashMap.empty(),
          decisions: HashMap.empty(),
          conversationUrl: (postId: string) => `/connect/fixture/viewer-key/c/${postId}`,
        };
        const sourceContent = mode === "direct" ? native : sanitizeSharedDocument(scope, native);
        const mirror = yield* seedConnectedQuote({ teamId: FRENS_TEAM_ID, content: sourceContent });
        const source = {
          kind: "reply",
          id: mode === "direct" ? mirror.localId : mirror.originRowId,
        } as const;
        const extensions = getBaseExtensions({ type: "comments" });

        for (const base of ["", "https://app.reintersect.com"]) {
          const viewerUrl = `${base}/connect/${mirror.connectionId}/viewer-key?message=message_1`;
          const viewer = sanitizeViewerDocument(
            { ...scope, messages: HashMap.make(["message_1", { url: viewerUrl }]) },
            native,
          );
          const exact = "See Message before deploying.\nMessage\nGuide";
          const anchor = createTextAnchor({
            text: projectAnchorText(viewer),
            start: 0,
            end: exact.length,
          });
          const attributes = Object.entries(quoteClipboardAttributes({ source, anchor }))
            .map(([name, value]) => `${name}="${value.replaceAll('"', "&quot;")}"`)
            .join(" ");
          const clipboard = `<div ${REI_CLIPBOARD_ORIGIN_MARKER} ${attributes}>${generateHTML(viewer, extensions)}</div>`;
          const parsed = generateJSON(clipboard, extensions);

          expect(JSON.stringify(parsed)).toContain("viewer-key");
          expect(projectAnchorText(sourceContent)).toBe(`${exact}\n`);

          const { content } = yield* validateWithPrisma({ content: parsed, ctx: BRUNO_CTX });
          const [quote] = getQuoteNodes(content);

          expect(quote?.attrs?.source).toEqual({ kind: "reply", id: mirror.localId });
          expect(quote?.attrs?.anchor.exact).toBe(exact);
          expect(projectAnchorText({ type: "doc", content: quote?.content })).toBe(`${exact}\n`);
          expect(quote?.content?.[0]?.content?.[0]?.marks).toEqual([{ type: "bold" }]);
          expect(JSON.stringify(content)).toContain("https://example.com/guide");
          expect(JSON.stringify(content)).not.toContain("/connect/");
          expect(JSON.stringify(content)).not.toContain("viewer-key");
          expect(JSON.stringify(content)).not.toContain(referenceAttrs.title);

          const forged = yield* validateWithPrisma({
            content: quotingDocument(source, exact.replace("before", "after"), anchor),
            ctx: BRUNO_CTX,
          }).pipe(Effect.exit);

          expect(Equal.equals(forged, Exit.fail(changedQuote))).toBe(true);
        }
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects media before normalizing a mapped quote",
    Effect.fn(
      function* () {
        const mirror = yield* seedConnectedQuote({ teamId: FRENS_TEAM_ID });
        const result = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [
              quoteNode({
                source: { kind: "reply", id: mirror.originRowId },
                anchor: BROWN_FOX_ANCHOR,
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "brown fox" }] },
                  { type: "image", attrs: { id: createId(), title: "photo.png", src: null } },
                ],
              }),
            ],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Quotes cannot contain files or images",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses an unknown viewer source without a readable local mirror",
    Effect.fn(
      function* () {
        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: createId() }, "brown fox"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "counts zero quotes in plain content",
    Effect.fn(
      function* () {
        const { count } = yield* validateWithPrisma({ content: SOURCE_BODY, ctx: BRUNO_CTX });

        expect(count).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote of the post body with case and whitespace differences",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const { count } = yield* validateWithPrisma({
          content: quotingDocument({ kind: "post", id: testPostId(0) }, "  Brown   FOX "),
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a drifted client start and rewrites the anchor from the source projection",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const input = quotingDocument(
          { kind: "post", id: testPostId(0) },
          "brown fox",
          DRIFTED_BROWN_FOX_ANCHOR,
        );
        const { count, content } = yield* validateWithPrisma({ content: input, ctx: BRUNO_CTX });

        expect(count).toBe(1);
        expect(getQuoteNodes(content)[0]?.attrs?.anchor).toEqual(BROWN_FOX_ANCHOR);
        expect(content.content?.[1]).toBe(input.content[1]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "returns the same content when the client anchor is already canonical",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const input = quotingDocument({ kind: "post", id: testPostId(0) }, "brown fox");
        const { content } = yield* validateWithPrisma({ content: input, ctx: BRUNO_CTX });

        expect(content).toBe(input);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a repeated phrase whose hint is equidistant from two occurrences",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPost.update({
          where: { id: testPostId(0) },
          data: { content: REPEATED_SOURCE_BODY },
        });

        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "post", id: testPostId(0) }, "brown fox", {
            exact: "brown fox",
            prefix: "zz",
            suffix: "zz",
            start: 7,
          }),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(changedQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote spanning two cells of a table row",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPost.update({
          where: { id: testPostId(0) },
          data: { content: TABLE_SOURCE_BODY },
        });

        const sourceText = projectAnchorText(TABLE_SOURCE_BODY);
        const start = sourceText.indexOf("Revenue");
        const { count } = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [
              quoteNode({
                source: { kind: "post", id: testPostId(0) },
                anchor: createTextAnchor({
                  text: sourceText,
                  start,
                  end: start + "Revenue\n10".length,
                }),
                content: quoteContentBlocks([{ type: "table", content: [REVENUE_ROW] }]),
              }),
            ],
          },
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote whose text was altered",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "post", id: testPostId(0) }, "brown wolf"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(changedQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote whose anchor no longer resolves in the source",
    Effect.fn(
      function* () {
        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "post", id: testPostId(0) }, "brown fox"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(changedQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote of a post the member cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.teamMessageBoardPost.update({
          where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
          data: { content: SOURCE_BODY },
        });

        const result = yield* validateWithPrisma({
          content: quotingDocument(
            { kind: "post", id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
            "brown fox",
          ),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote of a readable reply",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const reply = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            postId: testPostId(0),
            content: SOURCE_BODY,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        const { count } = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: reply.id }, "brown fox"),
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote of a reply the member cannot read",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const reply = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            content: SOURCE_BODY,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: reply.id }, "brown fox"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote of an unfiled chat message in a circle the member belongs to",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const message = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            teamId: FRENS_TEAM_ID,
            content: SOURCE_BODY,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        const { count } = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: message.id }, "brown fox"),
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote of an unfiled chat message in a circle the member is not in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const message = yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            teamId: FABIA_TEAM_ID,
            content: SOURCE_BODY,
            authorId: FABIA_MEMBER_ID,
          },
        });

        const result = yield* validateWithPrisma({
          content: quotingDocument({ kind: "reply", id: message.id }, "brown fox"),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "accepts a quote of the transcript line at a moment of a readable video",
    Effect.fn(
      function* () {
        const fileUploadId = yield* seedTranscribedVideo(testPostId(0));

        const { count } = yield* validateWithPrisma({
          content: videoQuotingDocument(
            fileUploadId,
            "  we lose MOST people on the second screen. ",
          ),
          ctx: BRUNO_CTX,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a video quote whose text differs from the transcript",
    Effect.fn(
      function* () {
        const fileUploadId = yield* seedTranscribedVideo(testPostId(0));

        const result = yield* validateWithPrisma({
          content: videoQuotingDocument(fileUploadId, "Everyone loves the second screen."),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unmatchedTranscript))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a video quote of an upload the member cannot read",
    Effect.fn(
      function* () {
        const fileUploadId = yield* seedTranscribedVideo(FABIA_ONLY_MENTION_VISUAL_POST_ID);

        const result = yield* validateWithPrisma({
          content: videoQuotingDocument(fileUploadId, CUE_TEXT),
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(unreadableVideoQuote))).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "skips an unchanged video quote already in the stored content",
    Effect.fn(
      function* () {
        const content = videoQuotingDocument(createId(), CUE_TEXT);

        const { count } = yield* validateWithPrisma({
          content,
          ctx: BRUNO_CTX,
          storedContent: content,
        });

        expect(count).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a quote containing an image",
    Effect.fn(
      function* () {
        yield* seedSourceBody();

        const result = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [
              quoteNode({
                source: { kind: "post", id: testPostId(0) },
                anchor: BROWN_FOX_ANCHOR,
                content: [
                  { type: "paragraph", content: [{ type: "text", text: "brown fox" }] },
                  { type: "image", attrs: { id: createId(), title: "photo.png", src: null } },
                ],
              }),
            ],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Quotes cannot contain files or images",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects undecodable quote attributes",
    Effect.fn(
      function* () {
        const result = yield* validateWithPrisma({
          content: {
            type: "doc",
            content: [{ type: "quote", attrs: { source: null }, content: [] }],
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "content",
                message: "Quote attributes are invalid",
              }),
            ),
          ),
        ).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
