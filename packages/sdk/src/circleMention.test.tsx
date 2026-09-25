/** @jsxImportSource @reintersect/sdk */

import { Document, Mention, Paragraph } from "@reintersect/sdk";
import { describe, expect, it, vi } from "vitest";
import { createReintersectClient } from "./promiseClient";

const CREATED_AT = "2026-07-20T12:00:00.000Z";
const UPDATED_AT = "2026-07-20T12:01:00.000Z";

describe("circle mention submissions", () => {
  it("sends a slug reference directly with no circle lookup", async () => {
    const fetchImplementation = vi.fn<typeof fetch>(async (input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const payload: unknown = await request.json();

      expect(request.method).toBe("POST");
      expect(new URL(request.url).pathname).toBe("/v0/conversations/conversation-id/replies");
      expect(payload).toEqual({
        content: {
          content: [
            {
              content: [
                {
                  attrs: {
                    contextLabel: null,
                    emoji: null,
                    itemType: "circle",
                    slug: "all-hands",
                    text: null,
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

      return new Response(
        JSON.stringify({
          author: {
            appStream: null,
            avatarUrl: null,
            displayName: "Ada Lovelace",
            id: "member-id",
            kind: "member",
          },
          content: {
            content: [
              {
                content: [
                  {
                    attrs: {
                      contextLabel: "Circle",
                      emoji: "🧭",
                      id: "circle-id",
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
    const { signal } = new AbortController();

    const result = await client.replies.create(
      {
        content: (
          <Document>
            <Paragraph>
              <Mention type="circle" slug="all-hands" />
            </Paragraph>
          </Document>
        ),
        conversationId: "conversation-id",
      },
      { signal, strict: true },
    );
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
        content: {
          content: [
            {
              content: [
                {
                  attrs: {
                    contextLabel: "Circle",
                    emoji: "🧭",
                    id: "circle-id",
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
