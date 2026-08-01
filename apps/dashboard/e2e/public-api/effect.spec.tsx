/** @jsxImportSource @reintersect/sdk/effect */

import {
  Bold,
  CodeBlock,
  Document,
  File,
  Mention,
  Paragraph,
  Reintersect,
  ReintersectClient,
} from "@reintersect/sdk/effect";
import { Effect } from "effect";
import { documentNode, documentNodeStringAttribute } from "$e2e/public-api/documents";
import { expect, test } from "$e2e/public-api/fixtures";
import { makeCountingFetch } from "$e2e/public-api/network";
import { PUBLIC_API_BASE_URL } from "$e2e/public-api/types";

test("Effect client exercises the compact customer API", async ({
  publicApiGraph,
  publicApiKeys,
}) => {
  const network = makeCountingFetch();

  const readWriteScenario = Effect.gen(function* () {
    const reintersect = yield* Reintersect;

    const identity = yield* reintersect.identity.whoami();
    expect(identity).toMatchObject({ access: "readWrite" });

    const firstCirclePage = yield* reintersect.circles.list({ limit: 1 });
    expect(firstCirclePage.items).toHaveLength(1);
    expect(firstCirclePage.nextCursor).toBe(firstCirclePage.items[0]?.id);
    const secondCirclePage = yield* reintersect.circles.list({
      cursor: firstCirclePage.nextCursor ?? undefined,
      limit: 1,
    });
    expect(secondCirclePage.items[0]?.id).not.toBe(firstCirclePage.items[0]?.id);

    const circle = yield* reintersect.circles.get({ slug: publicApiGraph.circleSlug });
    expect(circle).toMatchObject({
      description: "SDK integration testing and examples",
      emoji: "🧪",
      id: publicApiGraph.circleId,
      slug: publicApiGraph.circleSlug,
    });
    const concealedCircle = yield* reintersect.circles
      .get({ slug: publicApiGraph.hiddenCircleSlug })
      .pipe(Effect.flip);
    expect(concealedCircle).toMatchObject({ _tag: "ReintersectApiCircleNotFoundError" });

    const firstConversationPage = yield* reintersect.conversations.list({
      slug: publicApiGraph.circleSlug,
      limit: 1,
    });
    expect(firstConversationPage.items).toHaveLength(1);
    expect(firstConversationPage.nextCursor).toBe(firstConversationPage.items[0]?.id);
    const secondConversationPage = yield* reintersect.conversations.list({
      slug: publicApiGraph.circleSlug,
      cursor: firstConversationPage.nextCursor ?? undefined,
      limit: 1,
    });
    expect(secondConversationPage.items[0]?.id).not.toBe(firstConversationPage.items[0]?.id);
    const invalidCursor = yield* reintersect.conversations
      .list({
        slug: publicApiGraph.circleSlug,
        cursor: firstCirclePage.nextCursor ?? undefined,
      })
      .pipe(Effect.flip);
    expect(invalidCursor).toMatchObject({ _tag: "ReintersectApiInvalidCursorError" });

    const conversation = yield* reintersect.conversations.get({
      conversationId: publicApiGraph.conversationId,
    });
    expect(conversation.createdAt).toBeInstanceOf(Date);
    expect(conversation.updatedAt).toBeInstanceOf(Date);
    const concealedConversation = yield* reintersect.conversations
      .get({ conversationId: publicApiGraph.hiddenConversationId })
      .pipe(Effect.flip);
    expect(concealedConversation).toMatchObject({
      _tag: "ReintersectApiConversationNotFoundError",
    });
    const concealedReply = yield* reintersect.replies
      .get({ replyId: publicApiGraph.hiddenReplyId })
      .pipe(Effect.flip);
    expect(concealedReply).toMatchObject({ _tag: "ReintersectApiReplyNotFoundError" });
    expect(
      (yield* reintersect.replies.list({
        conversationId: publicApiGraph.conversationId,
      })).items,
    ).toEqual([]);

    const created = yield* reintersect.replies.create({
      conversationId: publicApiGraph.conversationId,
      content: (
        <Document>
          Shipped <Bold>with 😂</Bold> in <Mention type="circle" slug={publicApiGraph.circleSlug} />
          <File
            name={publicApiGraph.assetName}
            source={new TextEncoder().encode("Reintersect SDK Effect E2E")}
            type="text/plain"
          />
          <CodeBlock>😂</CodeBlock>
        </Document>
      ),
    });
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(documentNode(created.content, "emoji")).toMatchObject({ attrs: { name: "joy" } });
    const mention = documentNode(created.content, "mention");
    expect(mention).toMatchObject({
      attrs: {
        id: publicApiGraph.circleId,
        itemType: "circle",
        text: expect.any(String),
      },
    });
    expect(mention).not.toHaveProperty("attrs.slug");
    expect(documentNode(created.content, "codeBlock")).toMatchObject({
      content: [{ text: "😂", type: "text" }],
    });

    const fileId = documentNodeStringAttribute(created.content, "file", "id");
    const file = yield* reintersect.files.get({ fileId });
    expect(file).toMatchObject({
      id: fileId,
      mimeType: "text/plain",
      name: publicApiGraph.assetName,
    });
    expect(file.downloadUrlExpiresAt).toBeInstanceOf(Date);
    const downloaded = yield* reintersect.files.download({ fileId });
    expect(new TextDecoder().decode(downloaded.bytes)).toBe("Reintersect SDK Effect E2E");

    expect(yield* reintersect.replies.get({ replyId: created.id })).toMatchObject({
      id: created.id,
    });
    const subreply = yield* reintersect.replies.create({
      content: <Paragraph>Nested reply</Paragraph>,
      conversationId: publicApiGraph.conversationId,
      parentReplyId: created.id,
    });
    expect(subreply.parentReplyId).toBe(created.id);
    expect((yield* reintersect.replies.listSubreplies({ replyId: created.id })).items).toEqual([
      expect.objectContaining({ id: subreply.id }),
    ]);
    const nestingError = yield* reintersect.replies
      .create({
        content: <Paragraph>Too deeply nested</Paragraph>,
        conversationId: publicApiGraph.conversationId,
        parentReplyId: subreply.id,
      })
      .pipe(Effect.flip);
    expect(nestingError).toMatchObject({ _tag: "ReintersectApiReplyNestingLimitError" });

    const secondReply = yield* reintersect.replies.create({
      content: (
        <Document>
          <Paragraph>Explicit paragraph</Paragraph>
        </Document>
      ),
      conversationId: publicApiGraph.conversationId,
    });
    const firstReplyPage = yield* reintersect.replies.list({
      conversationId: publicApiGraph.conversationId,
      limit: 1,
    });
    expect(firstReplyPage.nextCursor).toBe(firstReplyPage.items[0]?.id);
    const invalidReplyCursor = yield* reintersect.replies
      .list({
        conversationId: publicApiGraph.conversationId,
        cursor: publicApiGraph.foreignReplyId,
      })
      .pipe(Effect.flip);
    expect(invalidReplyCursor).toMatchObject({ _tag: "ReintersectApiInvalidCursorError" });
    const secondReplyPage = yield* reintersect.replies.list({
      conversationId: publicApiGraph.conversationId,
      cursor: firstReplyPage.nextCursor ?? undefined,
      limit: 1,
    });
    expect([created.id, secondReply.id]).toContain(secondReplyPage.items[0]?.id);

    const updated = yield* reintersect.replies.update({
      content: {
        content: [{ content: [{ text: "Updated 😂", type: "text" }], type: "paragraph" }],
        type: "doc",
      },
      replyId: created.id,
    });
    expect(documentNode(updated.content, "emoji")).toMatchObject({ attrs: { name: "joy" } });
    const ownershipError = yield* reintersect.replies
      .update({
        content: <Paragraph>Ownership denied</Paragraph>,
        replyId: publicApiGraph.foreignReplyId,
      })
      .pipe(Effect.flip);
    expect(ownershipError).toMatchObject({ _tag: "ReintersectApiReplyNotOwnedError" });

    const requestsBeforeStrict = network.count();
    const strictError = yield* reintersect.replies
      .create(
        {
          content: (
            <Document>
              Freestanding strict text
              <File
                name={`strict-${publicApiGraph.assetName}`}
                source={new Uint8Array([1])}
                type="text/plain"
              />
            </Document>
          ),
          conversationId: publicApiGraph.conversationId,
        },
        { strict: true },
      )
      .pipe(Effect.flip);
    expect(strictError).toMatchObject({ _tag: "ReintersectDocumentInvalidStructureError" });
    const strictUpdateError = yield* reintersect.replies
      .update(
        {
          content: (
            <Document>
              Freestanding strict update
              <File
                name={`strict-update-${publicApiGraph.assetName}`}
                source={new Uint8Array([1])}
                type="text/plain"
              />
            </Document>
          ),
          replyId: created.id,
        },
        { strict: true },
      )
      .pipe(Effect.flip);
    expect(strictUpdateError).toMatchObject({
      _tag: "ReintersectDocumentInvalidStructureError",
    });
    expect(network.count()).toBe(requestsBeforeStrict);
  });
  await Effect.runPromise(
    readWriteScenario.pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: publicApiKeys.readWrite.key,
          baseUrl: PUBLIC_API_BASE_URL,
          fetch: network.fetch,
        }),
      ),
    ),
  );

  const readScenario = Effect.gen(function* () {
    const reintersect = yield* Reintersect;

    expect((yield* reintersect.identity.whoami()).access).toBe("read");
    const requestsBeforeDeniedMutation = network.count();
    const denied = yield* reintersect.replies
      .create({
        content: <Paragraph>Denied mutation</Paragraph>,
        conversationId: publicApiGraph.conversationId,
      })
      .pipe(Effect.flip);
    expect(denied).toMatchObject({ _tag: "ReintersectApiInsufficientAccessError" });
    expect(network.count()).toBe(requestsBeforeDeniedMutation + 1);
  });
  await Effect.runPromise(
    readScenario.pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: publicApiKeys.read.key,
          baseUrl: PUBLIC_API_BASE_URL,
          fetch: network.fetch,
        }),
      ),
    ),
  );

  await publicApiKeys.revoke(publicApiKeys.revocable);
  const revokedScenario = Effect.gen(function* () {
    const reintersect = yield* Reintersect;

    const error = yield* reintersect.identity.whoami().pipe(Effect.flip);
    expect(error).toMatchObject({ _tag: "ReintersectApiKeyInvalidError" });
  });
  await Effect.runPromise(
    revokedScenario.pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: publicApiKeys.revocable.key,
          baseUrl: PUBLIC_API_BASE_URL,
          fetch: network.fetch,
        }),
      ),
    ),
  );

  const invalidScenario = Effect.gen(function* () {
    const reintersect = yield* Reintersect;

    const error = yield* reintersect.identity.whoami().pipe(Effect.flip);
    expect(error).toMatchObject({ _tag: "ReintersectApiKeyInvalidError" });
  });
  await Effect.runPromise(
    invalidScenario.pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: "rei_invalid_playwright_key",
          baseUrl: PUBLIC_API_BASE_URL,
          fetch: network.fetch,
        }),
      ),
    ),
  );
});
