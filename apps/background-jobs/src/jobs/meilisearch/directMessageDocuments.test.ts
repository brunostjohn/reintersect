import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { loadDirectMessageDocument } from "./directMessageDocuments";

const ROW = {
  id: "dm-1",
  kind: "message",
  content: {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "Here's the receipt" }] },
      { type: "image", attrs: { id: "asset-receipt", title: "receipt.png" } },
    ],
  },
  attachments: [{ id: "asset-invoice", fileName: "invoice.pdf", mimeType: "application/pdf" }],
  createdAt: new Date("2026-10-01T09:00:00.000Z"),
  editedAt: null,
  fromMemberId: "member-1",
  toMemberId: "member-2",
  fromMember: {
    organizationId: "org-1",
    user: { name: "Ada Lovelace", firstName: "Ada", lastName: "Lovelace" },
  },
};

const rowLayer = (row: unknown) =>
  Layer.succeed(PrismaService, {
    memberChatMessage: { findUnique: vi.fn(() => Effect.succeed(row)) },
  } as never);

describe("loadDirectMessageDocument", () => {
  it.effect("names the message's files in assetText and keeps them out of the text", () =>
    Effect.gen(function* () {
      const document = yield* loadDirectMessageDocument("dm-1");

      expect(Option.getOrThrow(document)).toMatchObject({
        id: "dm-1",
        text: "Here's the receipt",
        assetText: '[image "receipt.png"]\n[file "invoice.pdf" (application/pdf)]',
      });
    }).pipe(Effect.provide(rowLayer(ROW))),
  );

  it.effect("leaves assetText off a message without files", () =>
    Effect.gen(function* () {
      const document = yield* loadDirectMessageDocument("dm-1");

      expect(Option.getOrThrow(document)).not.toHaveProperty("assetText");
    }).pipe(
      Effect.provide(
        rowLayer({
          ...ROW,
          content: { type: "doc", content: [ROW.content.content[0]] },
          attachments: [],
        }),
      ),
    ),
  );
});
