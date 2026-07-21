/** @jsxImportSource @reintersect/sdk */

import { describe, expect, it } from "@effect/vitest";
import { Document, Image } from "@reintersect/sdk";
import { Effect } from "effect";
import { vi } from "vitest";
import { ReintersectClient } from "./client";
import { createReintersectClient } from "./promiseClient";
import { Reintersect } from "./service";

const freestandingContent = () => (
  <Document>
    Freestanding text
    <Image alt="Graph" name="graph.png" source={new Uint8Array([1])} type="image/png" />
  </Document>
);

describe("strict reply documents", () => {
  it.effect("fails Effect create and update before upload or request", () => {
    const fetchImplementation = vi.fn<typeof fetch>();

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      const createError = yield* reintersect.replies
        .create(
          { content: freestandingContent(), conversationId: "conversation-id" },
          { strict: true },
        )
        .pipe(Effect.flip);
      const updateError = yield* reintersect.replies
        .update({ content: freestandingContent(), replyId: "reply-id" }, { strict: true })
        .pipe(Effect.flip);

      expect(createError).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        constraint: "blocks-only",
      });
      expect(updateError).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        constraint: "blocks-only",
      });
      expect(fetchImplementation).not.toHaveBeenCalled();
    }).pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: "rei_test",
          baseUrl: "https://example.com",
          fetch: fetchImplementation,
        }),
      ),
    );
  });

  it("returns async create and update failures before upload or request", async () => {
    const fetchImplementation = vi.fn<typeof fetch>();
    const client = createReintersectClient({
      apiKey: "rei_test",
      baseUrl: "https://example.com",
      fetch: fetchImplementation,
    });

    const create = await client.replies.create(
      { content: freestandingContent(), conversationId: "conversation-id" },
      { strict: true },
    );
    const update = await client.replies.update(
      { content: freestandingContent(), replyId: "reply-id" },
      { strict: true },
    );
    await client.close();

    expect(create.error).toMatchObject({
      _tag: "ReintersectDocumentInvalidStructureError",
      constraint: "blocks-only",
    });
    expect(update.error).toMatchObject({
      _tag: "ReintersectDocumentInvalidStructureError",
      constraint: "blocks-only",
    });
    expect(fetchImplementation).not.toHaveBeenCalled();
  });
});
