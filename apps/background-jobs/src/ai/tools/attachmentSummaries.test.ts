import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { assetKind } from "#assets/assetDocument";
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

describe("assetKind", () => {
  it.each([
    ["image/png", "image"],
    ["application/pdf", "pdf"],
    ["text/csv", "text"],
    ["application/json", "text"],
    ["application/x-sh", "text"],
    ["application/zip", "other"],
  ])("maps %s to %s", (mimeType, category) => {
    expect(assetKind(mimeType)).toBe(category);
  });
});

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
        },
        {
          id: "asset-1",
          fileName: "chart.png",
          mimeType: "image/png",
          fileSize: 10,
          uploadLocation: "Post",
          locationId: "post",
        },
        {
          id: "asset-3",
          fileName: "reply.png",
          mimeType: "image/png",
          fileSize: 30,
          uploadLocation: "Comment",
          locationId: "reply",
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
              { assetId: "asset-2", fileName: "data.csv", mediaCategory: "text", fileSize: 20 },
            ],
            [{ assetId: "asset-3", fileName: "reply.png", mediaCategory: "image", fileSize: 30 }],
            [],
          ]);
          expect(findMany).toHaveBeenCalledTimes(1);
          expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({
              where: {
                id: { in: ["asset-1", "asset-2", "asset-3", "asset-unknown"] },
                status: "Uploaded",
                member: { organizationId: "org-1" },
                OR: [
                  { uploadLocation: "Post", locationId: "post" },
                  { uploadLocation: "Comment", locationId: "reply" },
                  { uploadLocation: "Comment", locationId: "empty" },
                ],
              },
            }),
          );
        }),
      ),
      Effect.provide(layerWith(findMany)),
    );
  });

  it.effect("skips the lookup when no content references an attachment", () => {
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
