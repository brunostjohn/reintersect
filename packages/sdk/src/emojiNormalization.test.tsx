/** @jsxImportSource @reintersect/sdk */

import { Bold } from "@reintersect/sdk";
import { describe, expect, it, vi } from "vitest";
import { createReintersectClient } from "./promiseClient";

const CREATED_AT = "2026-07-20T12:00:00.000Z";
const UPDATED_AT = "2026-07-20T12:01:00.000Z";
const NORMALIZED_CONTENT = {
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
  ],
  type: "doc",
} as const;

describe("SDK emoji normalization", () => {
  it("sends and decodes semantic emoji nodes", async () => {
    const fetchImplementation = vi.fn<typeof fetch>(async (input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const payload: unknown = await request.json();

      expect(payload).toEqual({ content: NORMALIZED_CONTENT });

      return new Response(
        JSON.stringify({
          author: {
            appStream: null,
            avatarUrl: null,
            displayName: "Ada Lovelace",
            id: "member-id",
            kind: "member",
          },
          content: NORMALIZED_CONTENT,
          conversationId: "conversation-id",
          createdAt: CREATED_AT,
          id: "reply-id",
          parentReplyId: null,
          updatedAt: UPDATED_AT,
        }),
        { headers: { "content-type": "application/json" } },
      );
    });
    const client = createReintersectClient({
      apiKey: "rei_test",
      baseUrl: "https://example.com",
      fetch: fetchImplementation,
    });

    const result = await client.replies.create({
      content: <Bold>Shipped 😂 ❤️</Bold>,
      conversationId: "conversation-id",
    });
    await client.close();

    expect(result).toEqual({
      data: {
        author: {
          appStream: null,
          avatarUrl: null,
          displayName: "Ada Lovelace",
          id: "member-id",
          kind: "member",
        },
        content: NORMALIZED_CONTENT,
        conversationId: "conversation-id",
        createdAt: new Date(CREATED_AT),
        id: "reply-id",
        parentReplyId: null,
        updatedAt: new Date(UPDATED_AT),
      },
      error: null,
    });
    expect(fetchImplementation).toHaveBeenCalledOnce();
  });
});
