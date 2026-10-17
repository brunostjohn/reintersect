import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import {
  documentNode,
  paragraphNode,
  reintersectMentionNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { Effect, Option } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { replySharedAcrossConnection } from "#circleAgent/connection";
import { commentServerMutators } from "#mutations/server/comment";
import { postServerMutators } from "#mutations/server/post";

const mentionQuestion = documentNode([
  paragraphNode([reintersectMentionNode(), textNode(" what did we agree on pricing?")]),
]);
const plainFollowUp = documentNode([textParagraphNode("And the rollout date")]);

const TITLE = documentNode([textParagraphNode("Test Post")]);
const POST_ID = "test-post-c0nnect1";

interface ReplyOptions {
  readonly content: JSONContent;
  readonly internal?: boolean;
  readonly repliesToId?: string;
}

const connectCircle = Effect.fn("test.connectCircle")(function* (
  teamId: string,
  peerStatus: ConnectPeerStatus,
) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      secret: { create: { linkNonce: createId() } },
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
          {
            kind: "slack",
            role: "peer",
            status: peerStatus,
            displayName: "Rocicorp",
            chatChannelId: `C${createId()}`,
          },
        ],
      },
    },
  });
});

const connectReplyCircle = Effect.fn("test.connectReplyCircle")(function* (
  peerStatus: ConnectPeerStatus = "active",
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
    where: { id: testPostId(0) },
    select: { teamId: true },
  });

  yield* connectCircle(post.teamId, peerStatus);
});

const createReply = Effect.fn("test.createReply")(function* ({
  content,
  internal,
  repliesToId,
}: ReplyOptions) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(commentServerMutators.create, {
    args: {
      id,
      postId: testPostId(0),
      content,
      repliesToId,
      internal,
      createdAt,
      eventId: createUlid(createdAt),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

const seedRootReply = Effect.fn("test.seedRootReply")(function* (
  authorId: string,
  content: JSONContent,
) {
  const db = yield* PrismaService;

  const id = createId();
  const writtenAt = new Date(Date.now() - 1000);

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      postId: testPostId(0),
      authorId,
      triggeredByMemberId: authorId === CIRCLE_AGENT_ACTOR_ID ? FABIA_MEMBER_ID : null,
      content,
      createdAt: writtenAt,
      updatedAt: writtenAt,
    },
  });

  return id;
});

const createMentionPost = () => {
  const createdAt = Date.now();

  return runMutator(postServerMutators.create, {
    args: {
      createdAt,
      eventId: createUlid(createdAt),
      id: POST_ID,
      title: TITLE,
      content: mentionQuestion,
      teamSlug: "frens",
    },
    ctx: BRUNO_CTX,
  });
};

const agentTurns = Effect.gen(function* () {
  const bgJobs = yield* BackgroundJobsTest;

  const scheduled = yield* bgJobs.getScheduledJobs;

  return scheduled.filter((job) => job.jobId === "circle-agent-turn");
});

const createdEvent = (event: string, idKey: string, id: string) =>
  Effect.gen(function* () {
    const posthog = yield* PosthogTest;

    const captured = yield* posthog.getCapturedEvents;

    return captured.find(
      (candidate) => candidate.event === event && candidate.properties?.[idKey] === id,
    )?.properties;
  });

describe("[zero.server] circle agent in a connected circle", () => {
  it.effect(
    "never runs from a shared reply that mentions it",
    Effect.fn(
      function* () {
        yield* connectReplyCircle();

        const id = yield* createReply({ content: mentionQuestion });

        const turns = yield* agentTurns;
        const created = yield* createdEvent("message_board_post_comment_created", "comment_id", id);

        expect(turns).toEqual([]);
        expect(created).toBeDefined();
        expect(created).not.toHaveProperty("circle_agent_trigger");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "runs from an internal reply that mentions it",
    Effect.fn(
      function* () {
        yield* connectReplyCircle();

        const id = yield* createReply({ content: mentionQuestion, internal: true });

        const turns = yield* agentTurns;

        expect(turns).toMatchObject([
          { payload: { sourceReplyId: id, mode: "explicit", repliesToId: id } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "follows up under its own reply, which never crosses the connection",
    Effect.fn(
      function* () {
        yield* connectReplyCircle();

        const rootId = yield* seedRootReply(
          CIRCLE_AGENT_ACTOR_ID,
          documentNode([textParagraphNode("Pricing stays flat this quarter.")]),
        );
        const id = yield* createReply({ content: plainFollowUp, repliesToId: rootId });

        const turns = yield* agentTurns;

        expect(turns).toMatchObject([
          { payload: { sourceReplyId: id, mode: "implicit", repliesToId: rootId } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "never follows up from a shared reply in a thread whose root mentions it",
    Effect.fn(
      function* () {
        yield* connectReplyCircle();

        const rootId = yield* seedRootReply(BRUNO_CTX.memberId, mentionQuestion);

        yield* createReply({ content: plainFollowUp, repliesToId: rootId });

        expect(yield* agentTurns).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "treats a paused connection as connected",
    Effect.fn(
      function* () {
        yield* connectReplyCircle("paused");

        yield* createReply({ content: mentionQuestion });

        expect(yield* agentTurns).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect.each(["invited", "disconnected"] as const)(
    "runs from a shared reply while the only other peer is %s",
    (peerStatus) =>
      Effect.gen(function* () {
        yield* connectReplyCircle(peerStatus);

        const id = yield* createReply({ content: mentionQuestion });

        expect(yield* agentTurns).toMatchObject([
          { payload: { sourceReplyId: id, mode: "explicit" } },
        ]);
      }).pipe(
        Effect.provide(createServerTestLayer({ seed: true })),
        Effect.withConfigProvider(MockConfigProvider),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "never runs from a post that mentions it",
    Effect.fn(
      function* () {
        yield* connectCircle(FRENS_TEAM_ID, "active");

        yield* createMentionPost();

        const created = yield* createdEvent("message_board_post_created", "post_id", POST_ID);

        expect(yield* agentTurns).toEqual([]);
        expect(created).toBeDefined();
        expect(created).not.toHaveProperty("circle_agent_trigger");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.effect.each(["app", "imported", "agent"] as const)(
    "keeps replies under a %s conversation or reply in the workspace",
    (kind) =>
      Effect.gen(function* () {
        yield* connectCircle(FRENS_TEAM_ID, "active");

        const underRoot = yield* runInServerTransaction(
          replySharedAcrossConnection({
            teamId: FRENS_TEAM_ID,
            internal: false,
            rootAuthorKind: Option.some(kind),
            parentAuthorKind: Option.none(),
          }),
        );
        const underParent = yield* runInServerTransaction(
          replySharedAcrossConnection({
            teamId: FRENS_TEAM_ID,
            internal: false,
            rootAuthorKind: Option.some("member"),
            parentAuthorKind: Option.some(kind),
          }),
        );

        expect([underRoot, underParent]).toEqual([false, false]);
      }).pipe(
        Effect.provide(createServerTestLayer({ seed: true })),
        Effect.withConfigProvider(MockConfigProvider),
      ),
    { timeout: 30_000 },
  );

  it.effect(
    "runs from a post that mentions it once the connection ended",
    Effect.fn(
      function* () {
        yield* connectCircle(FRENS_TEAM_ID, "disconnected");

        yield* createMentionPost();

        expect(yield* agentTurns).toMatchObject([
          { payload: { postId: POST_ID, sourceReplyId: null, mode: "explicit" } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
