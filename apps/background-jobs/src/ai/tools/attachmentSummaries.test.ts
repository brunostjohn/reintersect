import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { attachmentSummaries } from "./attachmentSummaries";

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const attachmentDocument = (...nodes: ReadonlyArray<{ type: string; id: string }>) => ({
  type: "doc",
  content: nodes.map(({ type, id }) => ({ type, attrs: { id } })),
});

const layerWith = (findMany: ReturnType<typeof vi.fn>) =>
  Layer.mergeAll(
    Layer.succeed(CurrentUser, SUBJECT),
    Layer.succeed(PrismaService, { fileUpload: { findMany } } as never),
  );

describe("attachmentSummaries", () => {
  it.effect("loads every referenced upload once and groups summaries by location", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "asset-2",
          fileName: "data.csv",
          mimeType: "text/csv",
          fileSize: 20,
          uploadLocation: "Post",
          locationId: "post",
          commentId: null,
        },
        {
          id: "asset-1",
          fileName: "chart.png",
          mimeType: "image/png",
          fileSize: 10,
          uploadLocation: "Post",
          locationId: "post",
          commentId: null,
        },
        {
          id: "asset-3",
          fileName: "reply.png",
          mimeType: "image/png",
          fileSize: 30,
          uploadLocation: "Comment",
          locationId: "reply",
          commentId: null,
        },
      ]),
    );

    return attachmentSummaries([
      {
        key: "post",
        location: "Post",
        content: attachmentDocument(
          { type: "image", id: "asset-1" },
          { type: "file", id: "asset-2" },
        ),
      },
      {
        key: "reply",
        location: "Comment",
        content: attachmentDocument(
          { type: "image", id: "asset-1" },
          { type: "image", id: "asset-3" },
          { type: "file", id: "asset-unknown" },
        ),
      },
      { key: "empty", location: "Comment", content: { type: "doc", content: [] } },
    ]).pipe(
      Effect.tap((summaries) =>
        Effect.sync(() => {
          expect(summaries).toEqual([
            [
              { assetId: "asset-1", fileName: "chart.png", mediaCategory: "image", fileSize: 10 },
              {
                assetId: "asset-2",
                fileName: "data.csv",
                mediaCategory: "spreadsheet",
                fileSize: 20,
              },
            ],
            [{ assetId: "asset-3", fileName: "reply.png", mediaCategory: "image", fileSize: 30 }],
            [],
          ]);
          expect(findMany).toHaveBeenCalledTimes(1);
          expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                status: "Uploaded",
                member: { organizationId: "org-1" },
                OR: [
                  {
                    id: { in: ["asset-1", "asset-2", "asset-3", "asset-unknown"] },
                    OR: [
                      { uploadLocation: "Post", locationId: "post" },
                      { uploadLocation: "Comment", locationId: "reply" },
                      { uploadLocation: "Comment", locationId: "empty" },
                    ],
                  },
                  { commentId: "reply", uploadLocation: "Comment", locationId: "reply" },
                  { commentId: "empty", uploadLocation: "Comment", locationId: "empty" },
                ],
              },
            }),
          );
        }),
      ),
      Effect.provide(layerWith(findMany)),
    );
  });

  it.effect("loads attachment-only comments in input order with scoped uploads", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "asset-second",
          fileName: "second.pdf",
          mimeType: "application/pdf",
          fileSize: 20,
          uploadLocation: "Comment",
          locationId: "second",
          commentId: "second",
        },
        {
          id: "asset-first",
          fileName: "first.png",
          mimeType: "image/png",
          fileSize: 10,
          uploadLocation: "Comment",
          locationId: "first",
          commentId: "first",
        },
      ]),
    );

    return attachmentSummaries([
      { key: "first", location: "Comment", content: attachmentDocument() },
      { key: "post", location: "Post", content: attachmentDocument() },
      { key: "second", location: "Comment", content: attachmentDocument() },
      { key: "empty", location: "Comment", content: attachmentDocument() },
    ]).pipe(
      Effect.tap((summaries) =>
        Effect.sync(() => {
          expect(summaries).toEqual([
            [
              {
                assetId: "asset-first",
                fileName: "first.png",
                mediaCategory: "image",
                fileSize: 10,
              },
            ],
            [],
            [
              {
                assetId: "asset-second",
                fileName: "second.pdf",
                mediaCategory: "pdf",
                fileSize: 20,
              },
            ],
            [],
          ]);
          expect(findMany).toHaveBeenCalledTimes(1);
          expect(findMany).toHaveBeenCalledWith({
            where: {
              status: "Uploaded",
              member: { organizationId: "org-1" },
              OR: [
                {
                  id: { in: [] },
                  OR: [
                    { uploadLocation: "Comment", locationId: "first" },
                    { uploadLocation: "Post", locationId: "post" },
                    { uploadLocation: "Comment", locationId: "second" },
                    { uploadLocation: "Comment", locationId: "empty" },
                  ],
                },
                { commentId: "first", uploadLocation: "Comment", locationId: "first" },
                { commentId: "second", uploadLocation: "Comment", locationId: "second" },
                { commentId: "empty", uploadLocation: "Comment", locationId: "empty" },
              ],
            },
            select: {
              id: true,
              fileName: true,
              mimeType: true,
              fileSize: true,
              uploadLocation: true,
              locationId: true,
              commentId: true,
            },
          });
        }),
      ),
      Effect.provide(layerWith(findMany)),
    );
  });

  it.effect("deduplicates mixed uploads while preserving embedded reference order", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "asset-rail",
          fileName: "rail.pdf",
          mimeType: "application/pdf",
          fileSize: 30,
          uploadLocation: "Comment",
          locationId: "reply",
          commentId: "reply",
        },
        {
          id: "asset-shared",
          fileName: "shared.png",
          mimeType: "image/png",
          fileSize: 20,
          uploadLocation: "Comment",
          locationId: "reply",
          commentId: "reply",
        },
        {
          id: "asset-embedded",
          fileName: "embedded.csv",
          mimeType: "text/csv",
          fileSize: 10,
          uploadLocation: "Comment",
          locationId: "reply",
          commentId: null,
        },
      ]),
    );

    return attachmentSummaries([
      {
        key: "reply",
        location: "Comment",
        content: attachmentDocument(
          { type: "file", id: "asset-embedded" },
          { type: "image", id: "asset-shared" },
          { type: "file", id: "asset-shared" },
        ),
      },
    ]).pipe(
      Effect.tap((summaries) =>
        Effect.sync(() => {
          expect(summaries).toEqual([
            [
              {
                assetId: "asset-embedded",
                fileName: "embedded.csv",
                mediaCategory: "spreadsheet",
                fileSize: 10,
              },
              {
                assetId: "asset-shared",
                fileName: "shared.png",
                mediaCategory: "image",
                fileSize: 20,
              },
              { assetId: "asset-rail", fileName: "rail.pdf", mediaCategory: "pdf", fileSize: 30 },
            ],
          ]);
          expect(findMany).toHaveBeenCalledTimes(1);
        }),
      ),
      Effect.provide(layerWith(findMany)),
    );
  });

  it.effect("excludes unrelated comments and mismatched upload locations", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "asset-unrelated",
          fileName: "unrelated.png",
          mimeType: "image/png",
          fileSize: 10,
          uploadLocation: "Comment",
          locationId: "reply",
          commentId: "unrelated",
        },
        {
          id: "asset-wrong-id",
          fileName: "wrong-id.png",
          mimeType: "image/png",
          fileSize: 10,
          uploadLocation: "Comment",
          locationId: "unrelated",
          commentId: "reply",
        },
        {
          id: "asset-wrong-location",
          fileName: "wrong-location.png",
          mimeType: "image/png",
          fileSize: 10,
          uploadLocation: "Post",
          locationId: "reply",
          commentId: "reply",
        },
        {
          id: "asset-post-rail",
          fileName: "post.png",
          mimeType: "image/png",
          fileSize: 10,
          uploadLocation: "Post",
          locationId: "post",
          commentId: "post",
        },
      ]),
    );

    return attachmentSummaries([
      { key: "reply", location: "Comment", content: attachmentDocument() },
      { key: "post", location: "Post", content: attachmentDocument() },
    ]).pipe(
      Effect.tap((summaries) =>
        Effect.sync(() => {
          expect(summaries).toEqual([[], []]);
        }),
      ),
      Effect.provide(layerWith(findMany)),
    );
  });

  it.effect("skips the lookup for posts without embedded references", () => {
    const findMany = vi.fn(() => Effect.succeed([]));

    return attachmentSummaries([
      { key: "post", location: "Post", content: { type: "doc", content: [] } },
    ]).pipe(
      Effect.tap((summaries) =>
        Effect.sync(() => {
          expect(summaries).toEqual([[]]);
          expect(findMany).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(layerWith(findMany)),
    );
  });
});
