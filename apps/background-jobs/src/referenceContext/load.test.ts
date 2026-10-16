import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  CIRCLE_AGENT_ACTOR_ID,
  githubPullRequestRef,
  reintersectAgentRef,
  reintersectCallRef,
  reintersectDecisionRef,
  reintersectPostRef,
  webRef,
} from "@reintersect/effect/schema";
import {
  AiObservabilityDisabled,
  referenceContextRevision,
  WebPages,
} from "@reintersect/effect/services";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
  seedConversation,
} from "@reintersect/zero/test";
import { Effect, Layer, Option, Redacted, TestClock } from "effect";
import { vi } from "vitest";
import { loadReferenceContext } from "#referenceContext/load";
import { mirrorToSlack, seedConnectedCircle } from "#testFixtures/connectedCircles";

vi.mock("#memory/flag", async (importOriginal) => {
  const original = await importOriginal<typeof import("#memory/flag")>();
  const { Effect: EffectRuntime } = await import("effect");

  return { ...original, memoryEnabled: () => EffectRuntime.succeed(false) };
});

const dbLayer = createAllDbsLayer({ seed: true });

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      dbLayer,
      WebPages.Default.pipe(Layer.provide(dbLayer)),
      MeilisearchTestLayer,
      AiObservabilityDisabled,
      OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
        Layer.provide(FetchHttpClient.layer),
      ),
    ),
  ),
);

const NOW = Date.UTC(2026, 8, 25, 12);
const HOUR = 3_600_000;
const POST_ID = "load-context-post";
const OTHER_POST_ID = "load-context-other-post";
const LINKED_POST_ID = "load-context-linked-post";
const LINKED_CALL_ID = "load-context-linked-call";
const PAGE_URL = "https://docs.bullmq.io/guide/workers/stalled-jobs";
const PAGE_REF = webRef(PAGE_URL);
const PAGE_TEXT = "A job is stalled when its lock expires before the worker finishes it.";
const CONTENT_HASH = "page-hash-1";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedPostOptions {
  readonly content?: object;
  readonly id: string;
  readonly teamId: string;
}

const seedPost = Effect.fn("test.seedPost")(function* ({ content, id, teamId }: SeedPostOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: doc("Queue stalls"),
      content: content ?? doc("The digest queue keeps stalling after deploys and jobs run twice."),
    },
  });
});

const PR_REF = githubPullRequestRef({ repositoryFullName: "reintersect/reintersect", number: 7 });

const PR_BLOCK_POST = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [{ type: "text", text: "The digest queue keeps stalling after deploys." }],
    },
    {
      type: "referenceBlock",
      attrs: {
        provider: "github",
        identifier: "reintersect/reintersect#7",
        url: "https://github.com/reintersect/reintersect/pull/7",
        title: "Fix the stall",
      },
    },
  ],
};

const seedReintersectRecord = (externalRef: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectorResource.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Reintersect",
        externalRef,
        url: "https://app.reintersect.com/circles/all-hands",
        title: "",
        description: "",
        details: {},
        syncedAt: new Date(NOW),
      },
    }),
  );

const seedWebRecord = Effect.fn("test.seedWebRecord")(function* () {
  const db = yield* PrismaService;

  const page = yield* db.webPage.create({
    data: {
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
      title: "Stalled Jobs",
      description: "How BullMQ detects stalled jobs.",
      details: {},
      syncedAt: new Date(NOW),
      webPageId: page.id,
    },
  });
});

const seedRecord = (externalRef: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectorResource.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Github",
        externalRef,
        url: `https://github.com/reintersect/reintersect/pull/${externalRef.split("#")[1]}`,
        title: "A pull request",
        description: "",
        details: {},
        syncedAt: new Date(NOW),
      },
    }),
  );

interface SeedContextOptions {
  readonly externalRef: string;
  readonly generatedAt: Date | null;
  readonly postId: string;
}

const seedContext = ({ externalRef, generatedAt, postId }: SeedContextOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.referenceContext.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        postId,
        hostKey: "post",
        provider: externalRef.startsWith("web:") ? "Web" : "Github",
        externalRef,
        status: "ready",
        recordRevision: "rev-0",
        attempts: 2,
        generatedAt,
      },
    }),
  );

const load = (externalRef: string) =>
  loadReferenceContext({ commentId: null, externalRef, postId: POST_ID });

describe("loadReferenceContext", () => {
  it.effect(
    "loads the host, the page body and the revision of a web record",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedWebRecord();

        const loaded = Option.getOrThrow(yield* load(PAGE_REF));

        expect(loaded.host).toMatchObject({
          authorMemberId: BRUNO_MEMBER_ID,
          authorUserId: BRUNO_USER_ID,
          commentId: null,
          hostKey: "post",
          organizationId: REINTERSECT_ORG_ID,
          postId: POST_ID,
          teamId: ALL_HANDS_TEAM_ID,
        });
        expect(loaded.body).toStrictEqual(Option.some({ source: "readability", text: PAGE_TEXT }));
        expect(loaded.currentRevision).toBe(
          referenceContextRevision({
            title: "Stalled Jobs",
            description: "How BullMQ detects stalled jobs.",
            state: null,
            details: {},
            bodyRevision: CONTENT_HASH,
          }),
        );
        expect(loaded.prior).toBeNull();
        expect(loaded.dailyCap).toBe(300);
        expect(loaded.today).toBe("2026-09-25");
        expect(loaded.transcript).toContain("jobs run twice");
        expect(loaded.memory).toStrictEqual({ decisions: [], memories: [] });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes no shared line about a restricted record",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedWebRecord();
        yield* db.connectorResource.update({
          where: {
            organizationId_externalRef: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: PAGE_REF,
            },
          },
          data: { restricted: true },
        });

        expect(yield* load(PAGE_REF)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "counts generated lines per post without the row itself and per workspace over a day",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedPost({ id: OTHER_POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedWebRecord();
        yield* seedRecord("github:pr:reintersect/reintersect#1");
        yield* seedRecord("github:pr:reintersect/reintersect#2");
        yield* seedRecord("github:pr:reintersect/reintersect#3");
        yield* seedContext({
          externalRef: PAGE_REF,
          generatedAt: new Date(NOW - HOUR),
          postId: POST_ID,
        });
        yield* seedContext({
          externalRef: "github:pr:reintersect/reintersect#1",
          generatedAt: new Date(NOW - 2 * HOUR),
          postId: POST_ID,
        });
        yield* seedContext({
          externalRef: "github:pr:reintersect/reintersect#2",
          generatedAt: null,
          postId: POST_ID,
        });
        yield* seedContext({
          externalRef: "github:pr:reintersect/reintersect#3",
          generatedAt: new Date(NOW - 25 * HOUR),
          postId: POST_ID,
        });
        yield* seedContext({
          externalRef: "github:pr:reintersect/reintersect#1",
          generatedAt: new Date(NOW - 3 * HOUR),
          postId: OTHER_POST_ID,
        });

        const loaded = Option.getOrThrow(yield* load(PAGE_REF));

        expect(loaded.generatedCount).toBe(2);
        expect(loaded.generatedLast24h).toBe(3);
        expect(loaded.prior).toStrictEqual({
          attempts: 2,
          reason: null,
          recordRevision: "rev-0",
          status: "ready",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads the circle of a linked conversation for the privacy check",
    () =>
      Effect.gen(function* () {
        const linkedRef = reintersectPostRef(LINKED_POST_ID);

        yield* TestClock.setTime(NOW);
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedPost({ id: LINKED_POST_ID, teamId: FRENS_TEAM_ID });
        yield* Effect.flatMap(PrismaService, (db) =>
          db.connectorResource.create({
            data: {
              organizationId: REINTERSECT_ORG_ID,
              provider: "Reintersect",
              externalRef: linkedRef,
              url: "https://app.reintersect.com/circles/frens",
              title: "",
              description: "",
              details: {},
              syncedAt: new Date(NOW),
            },
          }),
        );

        const loaded = Option.getOrThrow(yield* load(linkedRef));

        expect(loaded.linked).toStrictEqual({ sharedWithTeamIds: [], teamId: FRENS_TEAM_ID });
        expect(loaded.body).toStrictEqual(Option.none());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads the circle of a linked call for the privacy check",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const linkedRef = reintersectCallRef(LINKED_CALL_ID);

        yield* TestClock.setTime(NOW);
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedPost({ id: LINKED_POST_ID, teamId: FRENS_TEAM_ID });
        yield* db.call.create({
          data: {
            id: LINKED_CALL_ID,
            organizationId: REINTERSECT_ORG_ID,
            teamId: FRENS_TEAM_ID,
            postId: LINKED_POST_ID,
            createdById: BRUNO_MEMBER_ID,
            status: "ended",
            shareToken: LINKED_CALL_ID,
            roomName: `call_${LINKED_CALL_ID}`,
          },
        });
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Reintersect",
            externalRef: linkedRef,
            url: `https://app.reintersect.com/circles/frens/conversation/${LINKED_POST_ID}/call/${LINKED_CALL_ID}`,
            title: "Call",
            description: "",
            details: { _tag: "reintersect", kind: "call", callId: LINKED_CALL_ID },
            syncedAt: new Date(NOW),
          },
        });

        const loaded = Option.getOrThrow(yield* load(linkedRef));

        expect(loaded.linked).toStrictEqual({ sharedWithTeamIds: [], teamId: FRENS_TEAM_ID });
        expect(loaded.details).toMatchObject({ kind: "call", access: "restricted" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "loads nothing for a record the workspace never stored",
    () =>
      Effect.gen(function* () {
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });

        expect(yield* load(PAGE_REF)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "loads a connected circle's line with the title the message carries",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW);
        yield* seedPost({ content: PR_BLOCK_POST, id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedRecord(PR_REF);

        const open = Option.getOrThrow(yield* load(PR_REF));

        yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);

        const connected = Option.getOrThrow(yield* load(PR_REF));

        expect(open.host.connected).toBe(false);
        expect(open.nodeTitle).toBeNull();
        expect(connected.host.connected).toBe(true);
        expect(connected.nodeTitle).toBe("Fix the stall");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a line on a reply that never crosses in open mode in a connected circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedRecord(PR_REF);
        yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);
        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: "load-context-internal",
              postId: POST_ID,
              authorId: BRUNO_MEMBER_ID,
              content: PR_BLOCK_POST,
              internal: true,
            },
            {
              id: "load-context-shared",
              postId: POST_ID,
              authorId: BRUNO_MEMBER_ID,
              content: PR_BLOCK_POST,
            },
          ],
        });
        yield* db.teamMessageBoardPostEvent.createMany({
          data: [
            {
              id: "load-context-internal-event",
              replyId: "load-context-internal",
              rootPostId: POST_ID,
              sortPath: "a",
            },
            {
              id: "load-context-shared-event",
              replyId: "load-context-shared",
              rootPostId: POST_ID,
              sortPath: "b",
            },
          ],
        });

        const loadFor = (commentId: string) =>
          loadReferenceContext({ commentId, externalRef: PR_REF, postId: POST_ID }).pipe(
            Effect.map(Option.getOrThrow),
          );
        const internal = yield* loadFor("load-context-internal");
        const shared = yield* loadFor("load-context-shared");

        expect(internal.host.connected).toBe(false);
        expect(internal.nodeTitle).toBeNull();
        expect(shared.host.connected).toBe(true);
        expect(shared.nodeTitle).toBe("Fix the stall");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a message in a conversation from chat as shared only where the chat is mirrored",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedRecord(PR_REF);
        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: { fromChat: true, authorId: CIRCLE_AGENT_ACTOR_ID },
        });
        yield* db.teamMessageBoardPostComment.createMany({
          data: [
            {
              id: "load-context-chat-internal",
              postId: POST_ID,
              teamId: ALL_HANDS_TEAM_ID,
              authorId: BRUNO_MEMBER_ID,
              content: PR_BLOCK_POST,
              internal: true,
            },
            {
              id: "load-context-chat-said",
              postId: POST_ID,
              teamId: ALL_HANDS_TEAM_ID,
              authorId: BRUNO_MEMBER_ID,
              content: PR_BLOCK_POST,
            },
          ],
        });
        yield* db.teamMessageBoardPostEvent.createMany({
          data: [
            {
              id: "load-context-chat-internal-event",
              replyId: "load-context-chat-internal",
              rootPostId: POST_ID,
              sortPath: "a",
            },
            {
              id: "load-context-chat-said-event",
              replyId: "load-context-chat-said",
              rootPostId: POST_ID,
              sortPath: "b",
            },
          ],
        });
        yield* db.circleStreamEntry.createMany({
          data: [
            {
              id: "load-context-chat-internal-entry",
              teamId: ALL_HANDS_TEAM_ID,
              kind: "message",
              messageId: "load-context-chat-internal",
            },
            {
              id: "load-context-chat-said-entry",
              teamId: ALL_HANDS_TEAM_ID,
              kind: "message",
              messageId: "load-context-chat-said",
            },
          ],
        });

        const loadFor = (commentId: string) =>
          loadReferenceContext({ commentId, externalRef: PR_REF, postId: POST_ID }).pipe(
            Effect.map(Option.getOrThrow),
          );
        const unconnected = yield* loadFor("load-context-chat-said");

        yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);

        const said = yield* loadFor("load-context-chat-said");
        const internal = yield* loadFor("load-context-chat-internal");

        expect(unconnected.host.connected).toBe(false);
        expect(said.host.connected).toBe(true);
        expect(said.nodeTitle).toBe("Fix the stall");
        expect(internal.host.connected).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a linked conversation in a connected circle only once the connection carries it",
    () =>
      Effect.gen(function* () {
        const linkedRef = reintersectPostRef(LINKED_POST_ID);

        yield* TestClock.setTime(NOW);
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedPost({ id: LINKED_POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedReintersectRecord(linkedRef);

        const circle = yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);
        const unshared = Option.getOrThrow(yield* load(linkedRef));

        yield* mirrorToSlack({ circle, postId: LINKED_POST_ID, postedAt: new Date(NOW) });

        const shared = Option.getOrThrow(yield* load(linkedRef));

        expect(unshared.linked).toStrictEqual({ sharedWithTeamIds: [], teamId: null });
        expect(shared.linked).toStrictEqual({ sharedWithTeamIds: [], teamId: ALL_HANDS_TEAM_ID });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a linked decision in a connected circle only once it was composed under the firewall",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const decisionId = "load-context-linked-decision";
        const linkedRef = reintersectDecisionRef(decisionId);

        yield* TestClock.setTime(NOW);
        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* seedPost({ id: LINKED_POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* db.teamMessageBoardPostDecisionRun.create({
          data: { id: `${decisionId}-run`, postId: LINKED_POST_ID, status: "published" },
        });
        yield* db.teamMessageBoardPostDecision.create({
          data: {
            id: decisionId,
            postId: LINKED_POST_ID,
            sourceRunId: `${decisionId}-run`,
            titleText: "Hold the price",
            summaryText: "Composed with workspace memory before the connection.",
            document: doc("Hold the price."),
          },
        });
        yield* seedReintersectRecord(linkedRef);

        const circle = yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);

        yield* mirrorToSlack({ circle, postId: LINKED_POST_ID, postedAt: new Date(NOW) });

        const composedOpen = Option.getOrThrow(yield* load(linkedRef));

        yield* db.teamMessageBoardPostDecision.update({
          where: { id: decisionId },
          data: { crossable: true },
        });

        const firewalled = Option.getOrThrow(yield* load(linkedRef));

        expect(composedOpen.linked).toStrictEqual({ sharedWithTeamIds: [], teamId: null });
        expect(firewalled.linked).toStrictEqual({
          sharedWithTeamIds: [],
          teamId: ALL_HANDS_TEAM_ID,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never reads an agent chat in a connected circle, even one shared with it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: new Date(NOW),
        });
        const chatRef = reintersectAgentRef(conversationId);

        yield* seedPost({ id: POST_ID, teamId: ALL_HANDS_TEAM_ID });
        yield* db.sharedCircleToMemberAgentConversation.create({
          data: { conversationId, teamId: ALL_HANDS_TEAM_ID, permission: "read" },
        });
        yield* seedReintersectRecord(chatRef);

        const open = Option.getOrThrow(yield* load(chatRef));

        yield* seedConnectedCircle(ALL_HANDS_TEAM_ID);

        const connected = Option.getOrThrow(yield* load(chatRef));

        expect(open.linked).toStrictEqual({
          sharedWithTeamIds: [ALL_HANDS_TEAM_ID],
          teamId: null,
        });
        expect(connected.linked).toStrictEqual({ sharedWithTeamIds: [], teamId: null });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
