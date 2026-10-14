import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { ALL_HANDS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { parseWebReferenceUrl, webRef } from "@reintersect/effect/schema";
import { makeReferenceBlockNode } from "@reintersect/tiptap/isomorphic";
import { Effect, Option } from "effect";
import { vi } from "vitest";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const PAGE_URL = "https://docs.bullmq.io/guide/workers/stalled-jobs";
const PAGE_IDENTIFIER = Option.getOrThrow(
  Option.fromNullable(parseWebReferenceUrl(PAGE_URL)),
).identifier;
const PAGE_REF = webRef(PAGE_IDENTIFIER);

const BLOCK_CONTENT: JSONContent = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "The stall Maya keeps seeing." }] },
    makeReferenceBlockNode({
      provider: "web",
      identifier: PAGE_IDENTIFIER,
      url: PAGE_URL,
      title: null,
    }),
  ],
};

const send = Effect.fn("test.sendChatMessage")(function* (content: JSONContent) {
  const createdAt = Date.now();
  const id = createId();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const startConversation = Effect.fn("test.startConversation")(function* (messageId: string) {
  const postId = createId();

  yield* runMutator(circleChatServerMutators.startConversation, {
    args: { teamId: ALL_HANDS_TEAM_ID, messageId, postId, correctionId: createId() },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const move = (messageId: string, toPostId: string | null) =>
  runMutator(circleChatServerMutators.moveMessages, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      messageIds: [messageId],
      toPostId,
      correctionId: createId(),
    },
    ctx: BRUNO_CTX,
  });

const seedLine = Effect.fn("test.seedChatLine")(function* (messageId: string) {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: PAGE_REF,
      url: PAGE_URL,
      title: "Stalled Jobs",
      description: "",
      details: {},
      syncedAt: new Date(),
    },
  });
  yield* db.referenceContext.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      postId: null,
      commentId: messageId,
      hostKey: messageId,
      provider: "Web",
      externalRef: PAGE_REF,
      status: "ready",
      line: "Explains the double runs Maya keeps seeing.",
    },
  });
});

const lineOf = (messageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.referenceContext.findMany({
      where: { commentId: messageId },
      select: { postId: true, status: true, line: true },
    }),
  );

describe("[zero.server] circleChat reference contexts", () => {
  it.effect(
    "schedules a why line for each block when a chat message is sent, keyed on the message",
    Effect.fn(
      function* () {
        const bgJobs = yield* BackgroundJobsTest;

        const messageId = yield* send(BLOCK_CONTENT);

        yield* send(validParagraphContent);

        const contexts = (yield* bgJobs.getScheduledJobs).filter(
          ({ jobId }) => jobId === "write-reference-context",
        );

        expect(contexts).toEqual([
          expect.objectContaining({
            payload: { postId: null, commentId: messageId, externalRef: PAGE_REF },
            options: expect.objectContaining({
              delay: 10_000,
              deduplication: expect.objectContaining({
                id: `reference-context:comment:${messageId}:${PAGE_REF}`,
              }),
            }),
          }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps a message's why line through filing, moving and unfiling",
    Effect.fn(
      function* () {
        const messageId = yield* send(BLOCK_CONTENT);

        yield* seedLine(messageId);

        const first = yield* startConversation(messageId);

        expect(yield* lineOf(messageId)).toEqual([
          { postId: first, status: "ready", line: expect.any(String) },
        ]);

        const second = yield* startConversation(yield* send(validParagraphContent));

        yield* move(messageId, second);

        expect(yield* lineOf(messageId)).toEqual([
          { postId: second, status: "ready", line: expect.any(String) },
        ]);

        yield* move(messageId, null);

        expect(yield* lineOf(messageId)).toEqual([
          { postId: null, status: "ready", line: expect.any(String) },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "leaves another message's why line where it is",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const kept = yield* send(BLOCK_CONTENT);
        const moving = yield* send(validParagraphContent);

        yield* seedLine(kept);
        yield* startConversation(moving);

        expect(
          yield* db.referenceContext.findMany({
            where: { externalRef: PAGE_REF },
            select: { commentId: true, postId: true },
          }),
        ).toEqual([{ commentId: kept, postId: null }]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
