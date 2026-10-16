import type {
  ReintersectApiPrincipal,
  ReintersectDocument,
  ReintersectJsonObject,
} from "@reintersect/api";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, pipe } from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { prepareReplyDocument } from "#public/documents";

const principal = {
  access: "readWrite",
  apiKeyId: "test-api-key",
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  workspaceId: REINTERSECT_ORG_ID,
} satisfies ReintersectApiPrincipal;

const mentionDocument = (...attributes: ReadonlyArray<ReintersectJsonObject>) =>
  ({
    content: [
      {
        content: pipe(
          attributes,
          Array.map((attrs) => ({ attrs, type: "mention" })),
        ),
        type: "paragraph",
      },
    ],
    type: "doc",
  }) satisfies ReintersectDocument;

const videoDocument = (id: string) =>
  ({
    content: [
      {
        attrs: {
          aspectRatio: "16:9",
          durationMs: 95_400,
          id,
          size: 4096,
          title: "Quarterly planning walkthrough",
          type: "video/mp4",
        },
        type: "video",
      },
    ],
    type: "doc",
  }) satisfies ReintersectDocument;

const TestLayer = createServerTestLayer({ seed: true });

describe("public reply document preparation", () => {
  it.effect("rejects authoring polls through the public API", () =>
    Effect.gen(function* () {
      const error = yield* prepareReplyDocument(
        {
          type: "doc",
          content: [
            {
              type: "poll",
              attrs: {
                id: "poll",
                question: "Day?",
                options: [
                  { id: "a", label: "Monday" },
                  { id: "b", label: "Tuesday" },
                ],
                allowMultiple: false,
                closesAt: null,
                published: false,
              },
            },
          ],
        },
        { principal },
      ).pipe(Effect.flip);
      expect(error).toMatchObject({ reason: "unsupported" });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rejects authoring integration blocks through the public API", () =>
    Effect.gen(function* () {
      const error = yield* prepareReplyDocument(
        {
          type: "doc",
          content: [
            {
              type: "integrationBlock",
              attrs: {
                blockId: "block_1",
                appId: "app_1",
                blockType: "deploy",
                title: "Deploy web",
                summary: "Ships main to production.",
              },
            },
          ],
        },
        { principal },
      ).pipe(Effect.flip);
      expect(error).toMatchObject({ reason: "unsupported" });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("normalizes supported emoji before persistence", () =>
    Effect.gen(function* () {
      const document: ReintersectDocument = {
        content: [
          {
            content: [{ marks: [{ type: "bold" }], text: "Shipped 😂 ❤️", type: "text" }],
            type: "paragraph",
          },
          {
            attrs: { language: "typescript" },
            content: [{ text: 'const face = "😂";', type: "text" }],
            type: "codeBlock",
          },
        ],
        type: "doc",
      };

      const prepared = yield* prepareReplyDocument(document, { principal });

      expect(prepared).toEqual({
        assetIds: [],
        document: {
          content: [
            {
              content: [
                { marks: [{ type: "bold" }], text: "Shipped ", type: "text" },
                { attrs: { name: "joy" }, marks: [{ type: "bold" }], type: "emoji" },
                { marks: [{ type: "bold" }], text: " ", type: "text" },
                { attrs: { name: "heart" }, marks: [{ type: "bold" }], type: "emoji" },
              ],
              type: "paragraph",
            },
            {
              attrs: { language: "typescript" },
              content: [{ text: 'const face = "😂";', type: "text" }],
              type: "codeBlock",
            },
          ],
          type: "doc",
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("normalizes verbatim emoji after reference paths are inspected", () =>
    Effect.gen(function* () {
      const text: ReintersectJsonObject = { text: "Hello 😂 ", type: "text" };
      const mention: ReintersectJsonObject = {
        attrs: { itemType: "circle", slug: "missing-circle" },
        type: "mention",
      };
      const paragraph: ReintersectJsonObject = {
        content: [text, mention],
        type: "paragraph",
      };
      const document: ReintersectDocument = {
        content: [paragraph],
        type: "doc",
      };

      const error = yield* prepareReplyDocument(document, { principal }).pipe(
        Effect.withSpan("reintersectApi.request"),
        Effect.flip,
      );

      expect(error).toMatchObject({
        _tag: "ReintersectApiCircleMentionUnavailableError",
        path: ["content", "content", 0, "content", 1, "attrs", "slug"],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("resolves slug and ID references to canonical trusted circle mentions", () =>
    Effect.gen(function* () {
      const document = mentionDocument(
        {
          contextLabel: "forged context",
          emoji: "forged emoji",
          itemType: "circle",
          slug: "all-hands",
          text: "forged text",
          unknown: "removed",
        },
        {
          contextLabel: "forged context",
          emoji: "forged emoji",
          id: ALL_HANDS_TEAM_ID,
          itemType: "circle",
          text: "forged text",
        },
      );

      const prepared = yield* prepareReplyDocument(document, { principal });

      expect(prepared).toEqual({
        assetIds: [],
        document: {
          content: [
            {
              content: [
                {
                  attrs: {
                    contextLabel: null,
                    emoji: "👩‍💻",
                    id: ALL_HANDS_TEAM_ID,
                    itemType: "circle",
                    text: "All Hands",
                  },
                  type: "mention",
                },
                {
                  attrs: {
                    contextLabel: null,
                    emoji: "👩‍💻",
                    id: ALL_HANDS_TEAM_ID,
                    itemType: "circle",
                    text: "All Hands",
                  },
                  type: "mention",
                },
              ],
              type: "paragraph",
            },
          ],
          type: "doc",
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("conceals missing and inaccessible circle slugs with the slug path", () =>
    Effect.gen(function* () {
      const errors = yield* Effect.forEach(["missing-circle", "austin-only"], (slug) =>
        prepareReplyDocument(mentionDocument({ itemType: "circle", slug }), { principal }).pipe(
          Effect.withSpan("reintersectApi.request"),
          Effect.flip,
        ),
      );

      expect(errors).toEqual([
        expect.objectContaining({
          _tag: "ReintersectApiCircleMentionUnavailableError",
          path: ["content", "content", 0, "content", 0, "attrs", "slug"],
          slug: "missing-circle",
        }),
        expect.objectContaining({
          _tag: "ReintersectApiCircleMentionUnavailableError",
          path: ["content", "content", 0, "content", 0, "attrs", "slug"],
          slug: "austin-only",
        }),
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("accepts a video node and collects its upload for association", () =>
    Effect.gen(function* () {
      const video = yield* createFileUpload({
        bucket: "mux",
        fileName: "Quarterly planning walkthrough",
        fileSize: 4096,
        mimeType: "video/mp4",
      });
      const document = videoDocument(video.id);

      const prepared = yield* prepareReplyDocument(document, { principal });

      expect(prepared).toEqual({ assetIds: [video.id], document });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rejects a video node whose upload does not exist", () =>
    Effect.gen(function* () {
      const error = yield* prepareReplyDocument(videoDocument(createId()), { principal }).pipe(
        Effect.flip,
      );

      expect(error).toMatchObject({
        _tag: "ReintersectApiInvalidAssetReferenceError",
        path: ["content", "content", 0, "attrs", "id"],
        reason: "missing",
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("resolves prototype-named circle slugs only within the caller's workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const localCircleId = createId();
      const sandboxMember = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
      });
      yield* Effect.forEach(
        [REINTERSECT_ORG_ID, SANDBOX_ORG_ID],
        (orgId) =>
          db.team.create({
            data: {
              emoji: "🧪",
              id: orgId === REINTERSECT_ORG_ID ? localCircleId : createId(),
              name: `Prototype Circle ${orgId}`,
              orgId,
              slug: "__proto__",
              teamMembers: {
                create: {
                  memberId: orgId === REINTERSECT_ORG_ID ? BRUNO_MEMBER_ID : sandboxMember.id,
                  role: "member",
                },
              },
              visibility: "private",
            },
          }),
        { discard: true },
      );

      const prepared = yield* prepareReplyDocument(
        mentionDocument({ itemType: "circle", slug: "__proto__" }),
        { principal },
      );

      expect(prepared).toEqual({
        assetIds: [],
        document: mentionDocument({
          contextLabel: null,
          emoji: "🧪",
          id: localCircleId,
          itemType: "circle",
          text: `Prototype Circle ${REINTERSECT_ORG_ID}`,
        }),
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});
