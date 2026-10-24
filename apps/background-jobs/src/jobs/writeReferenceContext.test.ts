import type { JSONContent } from "@tiptap/core";
import type { ReferenceContextOutput } from "#referenceContext/contextualisePrompt";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { webRef } from "@reintersect/effect/schema";
import {
  AiObservabilityDisabled,
  ReferenceDocumentText,
  ReintersectReferences,
  referenceContextRevision,
  WebPages,
} from "@reintersect/effect/services";
import { MeilisearchTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { proseText } from "@reintersect/tiptap/isomorphic/contentHelpers";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Cause, Effect, Exit, Layer, Option, Redacted, TestClock } from "effect";
import { vi } from "vitest";
import { seedVoiceHint } from "#circleChat/voice/testFixtures";
import { referenceContextHostKey } from "#exports/memorySync";
import {
  ReferenceContextGenerationFailedError,
  WriteReferenceContext,
} from "#jobs/writeReferenceContext";
import {
  REFERENCE_CONTEXT_CHAT_PROMPT_VERSION,
  REFERENCE_CONTEXT_PROMPT_VERSION,
} from "#referenceContext/contextualisePrompt";
import {
  ReferenceContextGeneration,
  ReferenceContextGenerationError,
  type ReferenceContextGenerationInput,
} from "#referenceContext/generate";
import { mirrorToSlack, seedConnectedCircle } from "#testFixtures/connectedCircles";

vi.mock("#memory/flag", async (importOriginal) => {
  const original = await importOriginal<typeof import("#memory/flag")>();
  const { Effect: EffectRuntime } = await import("effect");

  return { ...original, memoryEnabled: () => EffectRuntime.succeed(false) };
});

const NOW = Date.UTC(2026, 8, 25, 12);
const POST_ID = "write-context-post";
const PAGE_URL = "https://docs.bullmq.io/guide/workers/stalled-jobs";
const PAGE_REF = webRef(PAGE_URL);
const CONTENT_HASH = "page-hash-1";
const MODEL = "openai/gpt-5.6-luna";
const PAGE_TEXT =
  "A job is stalled when its lock expires before the worker finishes it. Long synchronous work that blocks the event loop stops the worker from renewing the lock.";
const QUOTE =
  "Long synchronous work that blocks the event loop stops the worker from renewing the lock.";
const LINE = "Explains the double runs: a busy worker loses its hold on the job.";
const THREAD =
  "The digest queue keeps stalling after deploys. Jobs sit in active for minutes, then run twice, and nobody knows why.";
const PAYLOAD = { postId: POST_ID, commentId: null, externalRef: PAGE_REF };
const WHERE = {
  postId_hostKey_externalRef: { postId: POST_ID, hostKey: "post", externalRef: PAGE_REF },
};
const TITLE = "Stalled Jobs";
const DESCRIPTION = "How BullMQ detects stalled jobs.";
const WEB_PAGE_ID = "write-context-page";
const DETAILS = {
  _tag: "web",
  webPageId: WEB_PAGE_ID,
  host: "docs.bullmq.io",
  crawlStatus: "ready",
};

const written = (overrides: Partial<ReferenceContextOutput> = {}): ReferenceContextOutput => ({
  decision: "write",
  reason: null,
  line: LINE,
  quote: QUOTE,
  memoryKey: null,
  ...overrides,
});

interface ModelStub {
  calls: number;
  answer: Effect.Effect<ReferenceContextOutput, ReferenceContextGenerationError>;
  inputs?: ReferenceContextGenerationInput[];
}

const generationLayer = (stub: ModelStub) =>
  Layer.succeed(
    ReferenceContextGeneration,
    ReferenceContextGeneration.make({
      generate: (input) =>
        Effect.suspend(() => {
          stub.calls += 1;
          stub.inputs?.push(input);

          return Effect.map(stub.answer, (output) => ({ costUsd: 0.0004, model: MODEL, output }));
        }),
    }),
  );

const dbLayer = createAllDbsLayer({ seed: true });

const testLayer = (stub: ModelStub) =>
  AgentMemory.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        dbLayer,
        WebPages.Default.pipe(Layer.provide(dbLayer)),
        ReintersectReferences.Default.pipe(
          Layer.provide(
            Layer.merge(
              dbLayer,
              Layer.succeed(ReferenceDocumentText, {
                titleText: (document) => proseText(document as JSONContent),
              }),
            ),
          ),
        ),
        MeilisearchTestLayer,
        RedisTestLayer,
        AiObservabilityDisabled,
        generationLayer(stub),
        OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
          Layer.provide(FetchHttpClient.layer),
        ),
      ),
    ),
  );

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const CURRENT_REVISION = referenceContextRevision({
  title: TITLE,
  description: DESCRIPTION,
  state: null,
  details: DETAILS,
  bodyRevision: CONTENT_HASH,
});

const seed = Effect.fn("test.seedWriteContext")(function* (thread: string) {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Queue stalls"),
      content: doc(thread),
    },
  });

  yield* db.webPage.create({
    data: {
      id: WEB_PAGE_ID,
      normalizedUrl: PAGE_URL,
      url: PAGE_URL,
      status: "Ready",
      contentHash: CONTENT_HASH,
      content: {
        create: {
          version: 1,
          text: PAGE_TEXT,
          source: "readability",
          truncated: false,
          fetchedAt: new Date(NOW),
        },
      },
    },
  });

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: PAGE_REF,
      url: PAGE_URL,
      title: TITLE,
      description: DESCRIPTION,
      details: DETAILS,
      syncedAt: new Date(NOW),
      webPageId: WEB_PAGE_ID,
    },
  });
});

interface SeedPriorOptions {
  readonly attempts: number;
  readonly reason: "generation" | null;
  readonly recordRevision: string;
  readonly status: "ready" | "failed";
}

const seedPrior = (data: SeedPriorOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.referenceContext.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        postId: POST_ID,
        hostKey: "post",
        provider: "Web",
        externalRef: PAGE_REF,
        line: "An older line.",
        ...data,
      },
    }),
  );

const storedRow = Effect.flatMap(PrismaService, (db) =>
  db.referenceContext.findUniqueOrThrow({ where: WHERE }),
);

const contextRuns = Effect.flatMap(PrismaService, (db) =>
  db.referenceContextRun.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      status: true,
      reason: true,
      model: true,
      promptVersion: true,
      recordRevision: true,
      input: true,
      output: true,
      inputMessageIds: true,
    },
  }),
);

const capturedContextEvents = Effect.map(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.flatten,
  Effect.map(Array.filter(({ event }) => event.startsWith("reference_context_"))),
);

const run = WriteReferenceContext.run(PAYLOAD, Option.none());

const CHAT_MESSAGE_ID = "write-context-chat-message";
const CHAT_EARLIER_ID = "write-context-chat-earlier";
const CHAT_HOST_TEXT = "Sharing the page on stalled jobs.";
const CHAT_AT = Date.UTC(2020, 0, 6, 12);

const seedChat = Effect.fn("test.seedChatWriteContext")(function* (earlier: string) {
  const db = yield* PrismaService;

  yield* seed(THREAD);
  yield* Effect.forEach(
    [
      { id: CHAT_EARLIER_ID, text: earlier, at: CHAT_AT - 60_000 },
      { id: CHAT_MESSAGE_ID, text: CHAT_HOST_TEXT, at: CHAT_AT },
    ],
    ({ id, text, at }) =>
      Effect.zipRight(
        db.teamMessageBoardPostComment.create({
          data: {
            id,
            postId: null,
            teamId: ALL_HANDS_TEAM_ID,
            authorId: BRUNO_MEMBER_ID,
            content: doc(text),
            createdAt: new Date(at),
          },
        }),
        db.circleStreamEntry.create({
          data: {
            id: `${id}-entry`,
            teamId: ALL_HANDS_TEAM_ID,
            kind: "message",
            messageId: id,
            createdAt: new Date(at),
          },
        }),
      ),
    { discard: true },
  );
});

const runChat = WriteReferenceContext.run(
  { postId: null, commentId: CHAT_MESSAGE_ID, externalRef: PAGE_REF },
  Option.none(),
);

const chatRow = Effect.flatMap(PrismaService, (db) =>
  db.referenceContext.findUniqueOrThrow({
    where: { commentId_externalRef: { commentId: CHAT_MESSAGE_ID, externalRef: PAGE_REF } },
  }),
);

const deliveries = Effect.flatMap(PrismaService, (db) =>
  db.connectDelivery.findMany({
    orderBy: { id: "asc" },
    select: { objectKind: true, op: true, sourceRowId: true, state: true, targetPeerId: true },
  }),
);

const connectToSlack = Effect.gen(function* () {
  const circle = yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);

  yield* mirrorToSlack({ circle, postId: POST_ID, postedAt: new Date(NOW - 3_600_000) });

  return circle;
});

describe("WriteReferenceContext", () => {
  it.effect(
    "writes a ready line with its quote, model, prompt version and revision",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        yield* seed(THREAD);
        yield* run;

        const row = yield* storedRow;
        const events = yield* capturedContextEvents;

        expect(stub.calls).toBe(1);
        expect(row).toMatchObject({
          status: "ready",
          reason: null,
          line: LINE,
          quote: QUOTE,
          model: MODEL,
          promptVersion: REFERENCE_CONTEXT_PROMPT_VERSION,
          recordRevision: CURRENT_REVISION,
          generatedAt: new Date(NOW),
          attempts: 1,
          provider: "Web",
          commentId: null,
        });
        expect(yield* contextRuns).toEqual([
          {
            status: "ready",
            reason: null,
            model: MODEL,
            promptVersion: REFERENCE_CONTEXT_PROMPT_VERSION,
            recordRevision: CURRENT_REVISION,
            input: expect.objectContaining({
              setting: "conversation",
              transcript: expect.any(String),
            }),
            output: expect.objectContaining({ decision: "write", line: LINE }),
            inputMessageIds: [],
          },
        ]);
        expect(events.map(({ event, properties }) => ({ event, properties }))).toEqual([
          {
            event: "reference_context_written",
            properties: expect.objectContaining({
              provider: "web",
              kind: "web_page",
              decision: "write",
              reason: "none",
              had_memory: false,
              had_quote: true,
            }),
          },
        ]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the revision empty when a gate skips the line",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        yield* seed("Sharing this.");
        yield* run;

        expect(stub.calls).toBe(0);
        expect(yield* storedRow).toMatchObject({
          status: "skipped",
          reason: "thread_too_thin",
          recordRevision: null,
          attempts: 0,
          line: null,
          generatedAt: null,
        });
        expect(yield* capturedContextEvents).toEqual([]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "records the model skip and captures it",
    () => {
      const stub: ModelStub = {
        calls: 0,
        answer: Effect.succeed(
          written({ decision: "skip", reason: "title_says_it", line: null, quote: null }),
        ),
      };

      return Effect.gen(function* () {
        yield* seed(THREAD);
        yield* run;

        expect(yield* storedRow).toMatchObject({
          status: "skipped",
          reason: "title_says_it",
          line: null,
          recordRevision: CURRENT_REVISION,
        });
        expect((yield* capturedContextEvents)[0]?.properties).toMatchObject({
          decision: "skip",
          reason: "title_says_it",
          had_quote: false,
        });
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "fails a line that breaks an invariant and captures the failure",
    () => {
      const stub: ModelStub = {
        calls: 0,
        answer: Effect.succeed(written({ line: "This page explains the stall." })),
      };

      return Effect.gen(function* () {
        yield* seed(THREAD);
        yield* run;

        expect(yield* storedRow).toMatchObject({
          status: "failed",
          reason: "invariant_banned",
          line: null,
          recordRevision: CURRENT_REVISION,
          attempts: 1,
        });
        expect(
          (yield* capturedContextEvents).map(({ event, properties }) => ({ event, properties })),
        ).toEqual([
          {
            event: "reference_context_failed",
            properties: expect.objectContaining({
              provider: "web",
              kind: "web_page",
              failure: "invariant",
            }),
          },
        ]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "starts the attempt count again when the record changed and adds to it when it did not",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        yield* seed(THREAD);
        yield* seedPrior({ attempts: 4, reason: null, recordRevision: "old-rev", status: "ready" });
        yield* run;

        expect(yield* storedRow).toMatchObject({
          status: "ready",
          line: LINE,
          attempts: 1,
          recordRevision: CURRENT_REVISION,
        });

        yield* Effect.flatMap(PrismaService, (db) =>
          db.referenceContext.update({
            where: WHERE,
            data: { status: "failed", reason: "generation", attempts: 2 },
          }),
        );
        yield* run;

        expect(yield* storedRow).toMatchObject({ status: "ready", attempts: 3 });
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing when a delivered job runs again",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        yield* seed(THREAD);
        yield* run;

        const first = yield* storedRow;

        yield* TestClock.adjust("1 minute");
        yield* run;

        expect(stub.calls).toBe(1);
        expect(yield* storedRow).toStrictEqual(first);
        expect(yield* capturedContextEvents).toHaveLength(1);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "hands a generation failure to BullMQ and marks the row failed once retries run out",
    () => {
      const stub: ModelStub = {
        calls: 0,
        answer: Effect.fail(new ReferenceContextGenerationError()),
      };
      const failure = new ReferenceContextGenerationFailedError({
        failure: "generation",
        kind: "web_page",
        memberId: BRUNO_MEMBER_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "web",
        setting: "conversation",
        teamId: ALL_HANDS_TEAM_ID,
        userId: BRUNO_USER_ID,
      });

      return Effect.gen(function* () {
        yield* seed(THREAD);

        const exit = yield* Effect.exit(run);

        expect(Exit.isFailure(exit)).toBe(true);
        expect(
          Option.map(Exit.causeOption(exit).pipe(Option.flatMap(Cause.failureOption)), (error) => ({
            _tag: error._tag,
            failure: "failure" in error ? error.failure : null,
          })),
        ).toStrictEqual(
          Option.some({ _tag: "ReferenceContextGenerationFailedError", failure: "generation" }),
        );
        expect(yield* storedRow).toMatchObject({
          status: "failed",
          reason: "generation",
          attempts: 1,
          recordRevision: CURRENT_REVISION,
          line: null,
        });
        expect(yield* contextRuns).toMatchObject([
          { status: "failed", reason: "generation", output: null, input: expect.any(Object) },
        ]);
        expect(yield* capturedContextEvents).toEqual([]);

        yield* WriteReferenceContext.onFinalFailure?.(PAYLOAD, Cause.fail(failure)) ?? Effect.void;

        expect(yield* storedRow).toMatchObject({ status: "failed", reason: "generation" });
        expect(
          (yield* capturedContextEvents).map(({ event, properties }) => ({ event, properties })),
        ).toEqual([
          {
            event: "reference_context_failed",
            properties: expect.objectContaining({ provider: "web", failure: "generation" }),
          },
        ]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "marks a connected circle's line as crossable and edits its Slack message once",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seed(THREAD);

        const circle = yield* connectToSlack;

        yield* run;

        expect(yield* storedRow).toMatchObject({
          status: "ready",
          line: LINE,
          promptVersion: REFERENCE_CONTEXT_PROMPT_VERSION,
          crossable: true,
        });
        expect(yield* deliveries).toStrictEqual([
          {
            objectKind: "post",
            op: "update",
            sourceRowId: POST_ID,
            state: "pending",
            targetPeerId: circle.slackPeerId,
          },
        ]);

        yield* db.connectDelivery.updateMany({ data: { state: "delivered" } });
        yield* run;

        expect(stub.calls).toBe(1);
        expect(yield* deliveries).toHaveLength(1);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a line on an internal reply in a connected circle off the viewer and Slack",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };
      const commentId = "write-context-internal-reply";

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seed(THREAD);
        yield* connectToSlack;
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            postId: POST_ID,
            authorId: BRUNO_MEMBER_ID,
            content: doc(`Internal: our margin depends on this. ${PAGE_URL}`),
            internal: true,
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: `${commentId}-event`,
            replyId: commentId,
            rootPostId: POST_ID,
            sortPath: "a",
          },
        });

        const queuedBefore = yield* deliveries;

        yield* WriteReferenceContext.run(
          { postId: POST_ID, commentId, externalRef: PAGE_REF },
          Option.none(),
        );

        expect(
          yield* db.referenceContext.findUniqueOrThrow({
            where: {
              postId_hostKey_externalRef: {
                postId: POST_ID,
                hostKey: referenceContextHostKey(commentId),
                externalRef: PAGE_REF,
              },
            },
          }),
        ).toMatchObject({ status: "ready", line: LINE, crossable: false });
        expect(yield* deliveries).toStrictEqual(queuedBefore);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "queues no Slack edit outside a connected circle",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        yield* seed(THREAD);
        yield* run;

        expect(yield* storedRow).toMatchObject({
          status: "ready",
          promptVersion: REFERENCE_CONTEXT_PROMPT_VERSION,
          crossable: false,
        });
        expect(yield* deliveries).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "refreshes a web card when its page lands without a line",
    () => {
      const stub: ModelStub = {
        calls: 0,
        answer: Effect.succeed(
          written({ decision: "skip", reason: "nothing_to_add", line: null, quote: null }),
        ),
      };

      return Effect.gen(function* () {
        yield* seed(THREAD);

        const circle = yield* connectToSlack;

        yield* run;

        expect(yield* storedRow).toMatchObject({ status: "skipped", line: null });
        expect(yield* deliveries).toMatchObject([
          { op: "update", sourceRowId: POST_ID, targetPeerId: circle.slackPeerId },
        ]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the line and its Slack edit together so a retry still queues the edit",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seed(THREAD);

        const circle = yield* connectToSlack;

        yield* db.$executeRawUnsafe(
          `CREATE FUNCTION test_refuse_delivery() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'delivery refused'; END; $$`,
        );
        yield* db.$executeRawUnsafe(
          `CREATE TRIGGER test_refuse_delivery BEFORE INSERT ON "ConnectDelivery" FOR EACH ROW EXECUTE FUNCTION test_refuse_delivery()`,
        );

        const refused = yield* Effect.exit(run);

        expect(Exit.isFailure(refused)).toBe(true);
        expect(yield* storedRow).toMatchObject({ status: "pending", line: null, crossable: false });
        expect(yield* deliveries).toStrictEqual([]);

        yield* db.$executeRawUnsafe(`DROP TRIGGER test_refuse_delivery ON "ConnectDelivery"`);
        yield* run;

        expect(stub.calls).toBe(2);
        expect(yield* storedRow).toMatchObject({ status: "ready", line: LINE, crossable: true });
        expect(yield* deliveries).toMatchObject([
          { op: "update", sourceRowId: POST_ID, targetPeerId: circle.slackPeerId },
        ]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "writes an unfiled chat message's line from the chat around it, keyed on the message",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()), inputs: [] };

      return Effect.gen(function* () {
        yield* seedChat(THREAD);
        yield* runChat;

        const row = yield* chatRow;
        const events = yield* capturedContextEvents;

        expect(stub.calls).toBe(1);
        expect(stub.inputs?.[0]?.prompt).toMatchObject({ setting: "chat" });
        expect(stub.inputs?.[0]?.prompt.transcript).toContain(THREAD);
        expect(stub.inputs?.[0]?.prompt.transcript).toContain(
          `(this message shares the link): ${CHAT_HOST_TEXT}`,
        );
        expect(stub.inputs?.[0]?.prompt.transcript.indexOf(THREAD)).toBeLessThan(
          stub.inputs?.[0]?.prompt.transcript.indexOf(CHAT_HOST_TEXT) ?? 0,
        );
        expect(row).toMatchObject({
          postId: null,
          commentId: CHAT_MESSAGE_ID,
          hostKey: CHAT_MESSAGE_ID,
          status: "ready",
          line: LINE,
          promptVersion: REFERENCE_CONTEXT_CHAT_PROMPT_VERSION,
          crossable: false,
        });
        expect(yield* contextRuns).toMatchObject([
          {
            status: "ready",
            promptVersion: REFERENCE_CONTEXT_CHAT_PROMPT_VERSION,
            inputMessageIds: expect.arrayContaining([CHAT_EARLIER_ID, CHAT_MESSAGE_ID]),
          },
        ]);
        expect(events.map(({ event, properties }) => ({ event, properties }))).toEqual([
          {
            event: "reference_context_written",
            properties: expect.objectContaining({ decision: "write", setting: "chat" }),
          },
        ]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "skips a chat message whose surrounding chat says nothing the item could speak to",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        yield* seedChat("Morning.");
        yield* runChat;

        expect(stub.calls).toBe(0);
        expect(yield* chatRow).toMatchObject({
          postId: null,
          status: "skipped",
          reason: "thread_too_thin",
        });
        expect(yield* contextRuns).toEqual([]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "keeps one line when the message is filed before its job runs",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChat(THREAD);
        yield* runChat;
        yield* db.teamMessageBoardPostComment.update({
          where: { id: CHAT_MESSAGE_ID },
          data: { postId: POST_ID },
        });
        yield* db.referenceContext.updateMany({
          where: { commentId: CHAT_MESSAGE_ID },
          data: { postId: POST_ID },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id: `${CHAT_MESSAGE_ID}-event`,
            replyId: CHAT_MESSAGE_ID,
            rootPostId: POST_ID,
            sortPath: "a",
          },
        });
        yield* runChat;

        expect(stub.calls).toBe(1);
        expect(
          yield* db.referenceContext.findMany({
            where: { commentId: CHAT_MESSAGE_ID },
            select: { postId: true, status: true },
          }),
        ).toStrictEqual([{ postId: POST_ID, status: "ready" }]);
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );

  it.effect(
    "holds a chat message's line back when the message already carries a hint",
    () => {
      const stub: ModelStub = { calls: 0, answer: Effect.succeed(written()) };

      return Effect.gen(function* () {
        yield* seedChat(THREAD);
        yield* seedVoiceHint({ replyId: CHAT_MESSAGE_ID, status: "answered" });
        yield* runChat;

        expect(stub.calls).toBe(1);
        expect(yield* chatRow).toMatchObject({
          commentId: CHAT_MESSAGE_ID,
          status: "skipped",
          reason: "voice_taken",
          line: null,
          quote: null,
          recordRevision: CURRENT_REVISION,
        });
        expect(yield* contextRuns).toMatchObject([{ status: "skipped", reason: "voice_taken" }]);
        expect(yield* capturedContextEvents).toEqual([]);

        yield* runChat;

        expect(stub.calls).toBe(1);
        expect(yield* chatRow).toMatchObject({ status: "skipped", reason: "voice_taken" });
      }).pipe(Effect.provide(testLayer(stub)));
    },
    { timeout: 60_000 },
  );
});
