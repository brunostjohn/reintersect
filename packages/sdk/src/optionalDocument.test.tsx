/** @jsxImportSource @reintersect/sdk */

import { describe, expect, it } from "@effect/vitest";
import { Bold, Fragment, Paragraph } from "@reintersect/sdk";
import { Reintersect, ReintersectClient } from "@reintersect/sdk/effect";
import { Effect } from "effect";
import { vi } from "vitest";
import { createReintersectClient } from "./promiseClient";

const CREATED_AT = "2026-07-20T12:00:00.000Z";
const UPDATED_AT = "2026-07-20T12:01:00.000Z";

const textDocument = (text: string) => ({
  content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
  type: "doc",
});

const boldDocument = (text: string) => ({
  content: [
    {
      content: [{ marks: [{ type: "bold" }], text, type: "text" }],
      type: "paragraph",
    },
  ],
  type: "doc",
});

interface ReplyFetchOptions {
  readonly createContent: unknown;
  readonly updateContent: unknown;
}

const makeReplyFetch = ({ createContent, updateContent }: ReplyFetchOptions) =>
  vi.fn<typeof fetch>(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const isCreate = request.method === "POST";
    const content = isCreate ? createContent : updateContent;
    const replyId = isCreate ? "created-reply" : "updated-reply";
    const path = isCreate ? "/v0/conversations/conversation-id/replies" : "/v0/replies/reply-id";

    expect(request.method).toBe(isCreate ? "POST" : "PATCH");
    expect(new URL(request.url).pathname).toBe(path);
    await expect(request.json()).resolves.toEqual({ content });

    return new Response(
      JSON.stringify({
        author: {
          appStream: null,
          avatarUrl: null,
          displayName: "Ada Lovelace",
          id: "member-id",
          kind: "member",
        },
        content,
        conversationId: "conversation-id",
        createdAt: CREATED_AT,
        id: replyId,
        parentReplyId: null,
        updatedAt: UPDATED_AT,
      }),
      { headers: { "content-type": "application/json" } },
    );
  });

describe("optional SDK Document roots", () => {
  it.effect("sends inferred documents through Effect create and update", () => {
    const createContent = boldDocument("Effect create");
    const updateContent = textDocument("Effect update");
    const fetchImplementation = makeReplyFetch({ createContent, updateContent });

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      const created = yield* reintersect.replies.create({
        content: <Bold>Effect create</Bold>,
        conversationId: "conversation-id",
      });
      const updated = yield* reintersect.replies.update({
        content: <>Effect update</>,
        replyId: "reply-id",
      });

      expect(created.content).toEqual(createContent);
      expect(updated.content).toEqual(updateContent);
      expect(fetchImplementation).toHaveBeenCalledTimes(2);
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

  it("sends inferred documents through Promise create and update", async () => {
    const createContent = textDocument("Promise create");
    const updateContent = boldDocument("Promise update");
    const fetchImplementation = makeReplyFetch({ createContent, updateContent });
    const client = createReintersectClient({
      apiKey: "rei_test",
      baseUrl: "https://example.com",
      fetch: fetchImplementation,
    });

    const created = await client.replies.create({
      content: <Fragment>Promise create</Fragment>,
      conversationId: "conversation-id",
    });
    const updated = await client.replies.update({
      content: <Bold>Promise update</Bold>,
      replyId: "reply-id",
    });
    await client.close();

    expect(created).toMatchObject({ data: { content: createContent }, error: null });
    expect(updated).toMatchObject({ data: { content: updateContent }, error: null });
    expect(fetchImplementation).toHaveBeenCalledTimes(2);
  });

  it.effect("rejects strict implicit roots before upload or request", () => {
    const fetchImplementation = vi.fn<typeof fetch>();

    return Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      const createError = yield* reintersect.replies
        .create(
          { content: <Bold>create</Bold>, conversationId: "conversation-id" },
          { strict: true },
        )
        .pipe(Effect.flip);
      const updateError = yield* reintersect.replies
        .update(
          {
            content: (
              <>
                <Paragraph>update</Paragraph>
              </>
            ),
            replyId: "reply-id",
          },
          { strict: true },
        )
        .pipe(Effect.flip);

      expect(createError._tag).toBe("ReintersectDocumentInvalidRootError");
      expect(updateError._tag).toBe("ReintersectDocumentInvalidRootError");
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

  it("rejects strict Promise roots before upload or request", async () => {
    const fetchImplementation = vi.fn<typeof fetch>();
    const client = createReintersectClient({
      apiKey: "rei_test",
      baseUrl: "https://example.com",
      fetch: fetchImplementation,
    });

    const created = await client.replies.create(
      { content: <Bold>create</Bold>, conversationId: "conversation-id" },
      { strict: true },
    );
    const updated = await client.replies.update(
      { content: <Fragment>update</Fragment>, replyId: "reply-id" },
      { strict: true },
    );
    await client.close();

    expect(created.error?._tag).toBe("ReintersectDocumentInvalidRootError");
    expect(updated.error?._tag).toBe("ReintersectDocumentInvalidRootError");
    expect(fetchImplementation).not.toHaveBeenCalled();
  });
});
