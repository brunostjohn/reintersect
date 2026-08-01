/** @jsxImportSource @reintersect/sdk */

import {
  Bold,
  CodeBlock,
  createReintersectClient,
  Document,
  File,
  Mention,
  Paragraph,
} from "@reintersect/sdk";
import { documentNode, documentNodeStringAttribute } from "$e2e/public-api/documents";
import { expect, test } from "$e2e/public-api/fixtures";
import { makeCountingFetch } from "$e2e/public-api/network";
import { expectResultError, resultData } from "$e2e/public-api/results";
import { PUBLIC_API_BASE_URL } from "$e2e/public-api/types";

test("async client exercises the compact customer API", async ({
  authRequest,
  publicApiGraph,
  publicApiKeys,
}) => {
  const network = makeCountingFetch();
  await using client = createReintersectClient({
    apiKey: publicApiKeys.readWrite.key,
    baseUrl: PUBLIC_API_BASE_URL,
    fetch: network.fetch,
  });

  const missingKeyResponse = await authRequest.get("/v0/identity/whoami");
  expect(missingKeyResponse.status()).toBe(401);
  expect(await missingKeyResponse.json()).toMatchObject({ _tag: "ReintersectApiKeyMissingError" });
  const preflight = await authRequest.fetch("/v0/identity/whoami", {
    headers: {
      "access-control-request-headers": "authorization, content-type",
      "access-control-request-method": "GET",
      origin: "https://customer.example",
    },
    method: "OPTIONS",
  });
  expect(preflight.status()).toBe(204);
  expect(preflight.headers()["access-control-allow-origin"]).toBe("*");
  expect(preflight.headers()["access-control-allow-credentials"]).toBeUndefined();

  const identity = resultData(await client.identity.whoami());
  expect(identity).toMatchObject({ access: "readWrite" });

  const firstCirclePage = resultData(await client.circles.list({ limit: 1 }));
  expect(firstCirclePage.items).toHaveLength(1);
  expect(firstCirclePage.nextCursor).toBe(firstCirclePage.items[0]?.id);
  const secondCirclePage = resultData(
    await client.circles.list({ cursor: firstCirclePage.nextCursor ?? undefined, limit: 1 }),
  );
  expect(secondCirclePage.items[0]?.id).not.toBe(firstCirclePage.items[0]?.id);

  const circle = resultData(await client.circles.get({ slug: publicApiGraph.circleSlug }));
  expect(circle).toMatchObject({
    description: "SDK integration testing and examples",
    emoji: "🧪",
    id: publicApiGraph.circleId,
    slug: publicApiGraph.circleSlug,
  });
  expectResultError(
    await client.circles.get({ slug: publicApiGraph.hiddenCircleSlug }),
    "ReintersectApiCircleNotFoundError",
  );

  const firstConversationPage = resultData(
    await client.conversations.list({ slug: publicApiGraph.circleSlug, limit: 1 }),
  );
  expect(firstConversationPage.items).toHaveLength(1);
  expect(firstConversationPage.nextCursor).toBe(firstConversationPage.items[0]?.id);
  const secondConversationPage = resultData(
    await client.conversations.list({
      slug: publicApiGraph.circleSlug,
      cursor: firstConversationPage.nextCursor ?? undefined,
      limit: 1,
    }),
  );
  expect(secondConversationPage.items[0]?.id).not.toBe(firstConversationPage.items[0]?.id);
  expectResultError(
    await client.conversations.list({
      slug: publicApiGraph.circleSlug,
      cursor: firstCirclePage.nextCursor ?? undefined,
    }),
    "ReintersectApiInvalidCursorError",
  );

  const conversation = resultData(
    await client.conversations.get({ conversationId: publicApiGraph.conversationId }),
  );
  expect(conversation.createdAt).toBeInstanceOf(Date);
  expect(conversation.updatedAt).toBeInstanceOf(Date);
  expectResultError(
    await client.conversations.get({ conversationId: publicApiGraph.hiddenConversationId }),
    "ReintersectApiConversationNotFoundError",
  );
  expectResultError(
    await client.replies.get({ replyId: publicApiGraph.hiddenReplyId }),
    "ReintersectApiReplyNotFoundError",
  );
  expect(
    resultData(
      await client.replies.list({
        conversationId: publicApiGraph.conversationId,
      }),
    ).items,
  ).toEqual([]);

  const created = resultData(
    await client.replies.create({
      conversationId: publicApiGraph.conversationId,
      content: (
        <Document>
          Shipped <Bold>with 😂</Bold> in <Mention type="circle" slug={publicApiGraph.circleSlug} />
          <File
            name={publicApiGraph.assetName}
            source={new TextEncoder().encode("Reintersect SDK E2E")}
            type="text/plain"
          />
          <CodeBlock>😂</CodeBlock>
        </Document>
      ),
    }),
  );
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
  const file = resultData(await client.files.get({ fileId }));
  expect(file).toMatchObject({
    id: fileId,
    mimeType: "text/plain",
    name: publicApiGraph.assetName,
  });
  expect(file.downloadUrlExpiresAt).toBeInstanceOf(Date);
  const downloaded = resultData(await client.files.download({ fileId }));
  expect(new TextDecoder().decode(downloaded.bytes)).toBe("Reintersect SDK E2E");

  expect(resultData(await client.replies.get({ replyId: created.id }))).toMatchObject({
    id: created.id,
  });
  const subreply = resultData(
    await client.replies.create({
      content: <Paragraph>Nested reply</Paragraph>,
      conversationId: publicApiGraph.conversationId,
      parentReplyId: created.id,
    }),
  );
  expect(subreply.parentReplyId).toBe(created.id);
  expect(resultData(await client.replies.listSubreplies({ replyId: created.id })).items).toEqual([
    expect.objectContaining({ id: subreply.id }),
  ]);
  expectResultError(
    await client.replies.create({
      content: <Paragraph>Too deeply nested</Paragraph>,
      conversationId: publicApiGraph.conversationId,
      parentReplyId: subreply.id,
    }),
    "ReintersectApiReplyNestingLimitError",
  );

  const secondReply = resultData(
    await client.replies.create({
      content: (
        <Document>
          <Paragraph>Explicit paragraph</Paragraph>
        </Document>
      ),
      conversationId: publicApiGraph.conversationId,
    }),
  );
  const firstReplyPage = resultData(
    await client.replies.list({ conversationId: publicApiGraph.conversationId, limit: 1 }),
  );
  expect(firstReplyPage.nextCursor).toBe(firstReplyPage.items[0]?.id);
  expectResultError(
    await client.replies.list({
      conversationId: publicApiGraph.conversationId,
      cursor: publicApiGraph.foreignReplyId,
    }),
    "ReintersectApiInvalidCursorError",
  );
  const secondReplyPage = resultData(
    await client.replies.list({
      conversationId: publicApiGraph.conversationId,
      cursor: firstReplyPage.nextCursor ?? undefined,
      limit: 1,
    }),
  );
  expect([created.id, secondReply.id]).toContain(secondReplyPage.items[0]?.id);

  const updated = resultData(
    await client.replies.update({
      content: {
        content: [{ content: [{ text: "Updated 😂", type: "text" }], type: "paragraph" }],
        type: "doc",
      },
      replyId: created.id,
    }),
  );
  expect(documentNode(updated.content, "emoji")).toMatchObject({ attrs: { name: "joy" } });
  expectResultError(
    await client.replies.update({
      content: <Paragraph>Ownership denied</Paragraph>,
      replyId: publicApiGraph.foreignReplyId,
    }),
    "ReintersectApiReplyNotOwnedError",
  );

  const requestsBeforeStrict = network.count();
  const controller = new AbortController();
  expectResultError(
    await client.replies.create(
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
      { signal: controller.signal, strict: true },
    ),
    "ReintersectDocumentInvalidStructureError",
  );
  expectResultError(
    await client.replies.update(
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
      { signal: controller.signal, strict: true },
    ),
    "ReintersectDocumentInvalidStructureError",
  );
  expect(network.count()).toBe(requestsBeforeStrict);

  await using readClient = createReintersectClient({
    apiKey: publicApiKeys.read.key,
    baseUrl: PUBLIC_API_BASE_URL,
    fetch: network.fetch,
  });
  expect(resultData(await readClient.identity.whoami()).access).toBe("read");
  const requestsBeforeDeniedMutation = network.count();
  expectResultError(
    await readClient.replies.create({
      content: <Paragraph>Denied mutation</Paragraph>,
      conversationId: publicApiGraph.conversationId,
    }),
    "ReintersectApiInsufficientAccessError",
  );
  expect(network.count()).toBe(requestsBeforeDeniedMutation + 1);
  await using revokedClient = createReintersectClient({
    apiKey: publicApiKeys.revocable.key,
    baseUrl: PUBLIC_API_BASE_URL,
    fetch: network.fetch,
  });
  await publicApiKeys.revoke(publicApiKeys.revocable);
  expectResultError(await revokedClient.identity.whoami(), "ReintersectApiKeyInvalidError");
  await using invalidClient = createReintersectClient({
    apiKey: "rei_invalid_playwright_key",
    baseUrl: PUBLIC_API_BASE_URL,
    fetch: network.fetch,
  });
  expectResultError(await invalidClient.identity.whoami(), "ReintersectApiKeyInvalidError");
});
