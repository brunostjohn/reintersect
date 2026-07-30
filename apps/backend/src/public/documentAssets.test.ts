import type { ReintersectApiPrincipal, ReintersectDocument } from "@reintersect/api";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { prepareReplyDocument } from "#public/documents";

const principal = {
  access: "readWrite",
  apiKeyId: "test-api-key",
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  workspaceId: REINTERSECT_ORG_ID,
} satisfies ReintersectApiPrincipal;

const assetDocument = (
  kind: "file" | "image",
  id: string,
  attributes: Readonly<Record<string, unknown>> = {},
) =>
  ({
    content: [{ attrs: { ...attributes, id }, type: kind }],
    type: "doc",
  }) as ReintersectDocument;

const TestLayer = createServerTestLayer({ seed: true });

describe("public reply asset canonicalization", () => {
  it.effect("rejects missing, wrong-owner, unready, and conflicting asset references", () =>
    Effect.gen(function* () {
      const wrongOwner = yield* createFileUpload({ memberId: FABIA_MEMBER_ID });
      const pending = yield* createFileUpload({ status: "Pending" });
      const conflicting = yield* createFileUpload({
        locationId: "another-reply",
        uploadLocation: "Comment",
      });
      const references = [
        { id: "missing-upload", reason: "missing" },
        { id: wrongOwner.id, reason: "missing" },
        { id: pending.id, reason: "not-ready" },
        { id: conflicting.id, reason: "conflict" },
      ] as const;

      const errors = yield* Effect.forEach(references, ({ id }) =>
        prepareReplyDocument(assetDocument("file", id), { principal }).pipe(Effect.flip),
      );

      expect(errors).toEqual(
        references.map(({ id, reason }) =>
          expect.objectContaining({
            _tag: "ReintersectApiInvalidAssetReferenceError",
            assetId: id,
            path: ["content", "content", 0, "attrs", "id"],
            reason,
          }),
        ),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rejects syntactically invalid IDs and non-image uploads used as images", () =>
    Effect.gen(function* () {
      const textFile = yield* createFileUpload({ mimeType: "text/plain" });
      const errors = yield* Effect.forEach(
        [assetDocument("file", " "), assetDocument("image", textFile.id)],
        (document) => prepareReplyDocument(document, { principal }).pipe(Effect.flip),
      );

      expect(errors).toEqual([
        expect.objectContaining({
          _tag: "ReintersectApiInvalidAssetReferenceError",
          assetId: " ",
          reason: "missing",
        }),
        expect.objectContaining({
          _tag: "ReintersectApiInvalidAssetReferenceError",
          assetId: textFile.id,
          reason: "conflict",
        }),
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("allows same-reply assets on update and restores canonical metadata", () =>
    Effect.gen(function* () {
      const replyId = "existing-reply";
      const file = yield* createFileUpload({
        fileName: "trusted.txt",
        fileSize: 17,
        locationId: replyId,
        mimeType: "text/plain",
        uploadLocation: "Comment",
      });
      const image = yield* createFileUpload({
        fileName: "trusted.png",
        fileSize: 31,
        locationId: replyId,
        mimeType: "image/png",
        uploadLocation: "Comment",
      });
      const content: ReintersectDocument = {
        content: [
          {
            attrs: {
              file: "forged",
              id: file.id,
              size: 999,
              title: "forged.txt",
              type: "application/pdf",
            },
            type: "file",
          },
          {
            attrs: {
              alt: "Editable description",
              blurhash: "forged",
              height: 999,
              id: image.id,
              src: "https://attacker.example/image.png",
              title: "forged.png",
              width: 999,
            },
            type: "image",
          },
        ],
        type: "doc",
      };

      const prepared = yield* prepareReplyDocument(content, {
        existingReplyId: replyId,
        principal,
      });

      expect(prepared.document).toEqual({
        content: [
          {
            attrs: {
              file: null,
              id: file.id,
              size: 17,
              title: "trusted.txt",
              type: "text/plain",
            },
            type: "file",
          },
          {
            attrs: {
              alt: "Editable description",
              blurhash: null,
              height: null,
              id: image.id,
              src: image.id,
              title: "trusted.png",
              width: null,
            },
            type: "image",
          },
        ],
        type: "doc",
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});
