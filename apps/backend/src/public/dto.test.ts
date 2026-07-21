import { describe, expect, it } from "@effect/vitest";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect } from "effect";
import { toReintersectReply } from "@/public/dto";

describe("public document responses", () => {
  it.effect("normalizes verbatim emoji in stored reply documents", () =>
    Effect.gen(function* () {
      const createdAt = new Date("2026-07-20T12:00:00.000Z");
      const updatedAt = new Date("2026-07-20T12:01:00.000Z");
      const reply = yield* toReintersectReply({
        author: {
          id: "member-id",
          user: { image: null, name: "Ada Lovelace" },
        },
        authorId: "member-id",
        content: {
          content: [
            {
              content: [{ text: "Shipped 😂", type: "text" }],
              type: "paragraph",
            },
          ],
          type: "doc",
        },
        createdAt,
        id: "reply-id",
        postId: "conversation-id",
        repliesToId: null,
        updatedAt,
      });

      expect(reply.content).toEqual({
        content: [
          {
            content: [
              { text: "Shipped ", type: "text" },
              { attrs: { name: "joy" }, type: "emoji" },
            ],
            type: "paragraph",
          },
        ],
        type: "doc",
      });
    }).pipe(Effect.provide(S3TestLayer)),
  );
});
