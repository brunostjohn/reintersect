import type { ConnectPeerStatus } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { scopeKey } from "@reintersect/agent-memory";
import { BRUNO_MEMBER_ID, PrismaService, testPostId } from "@reintersect/database";
import { ActorKind } from "@reintersect/database/generatedClient";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import {
  ALL_HANDS_TEAM_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, HashSet, Option, Order, Record } from "effect";
import { deliveryPolicy } from "#connect/policy";
import {
  CONNECT_LOCAL_AUTHOR_KINDS,
  CONNECT_MIRRORED_CHAT_MESSAGE_WHERE,
  CONNECT_SHARED_REPLY_WHERE,
  connectedCircleIds,
  connectedCirclePeerId,
  crossableMemoryIds,
  hostCrossesConnection,
} from "#services/connectedCircles";

const testLayer = createAllDbsLayer({ seed: true });

interface SeedPeer {
  readonly id: string;
  readonly kind: "reintersect" | "slack" | "discord";
  readonly role: "host" | "peer";
  readonly status: ConnectPeerStatus;
  readonly teamId?: string;
  readonly chatChannelKind?: "text" | "forum";
}

const seedConnection = Effect.fn("test.seedConnection")(function* (peers: ReadonlyArray<SeedPeer>) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: { create: peers.map((peer) => ({ ...peer, displayName: peer.id })) },
    },
  });
});

const connectedAmong = (teamIds: ReadonlyArray<string>) =>
  connectedCircleIds(teamIds).pipe(
    Effect.map((connected) => Array.sort(HashSet.toValues(connected), Order.string)),
  );

describe("connectedCircleIds", () => {
  it.effect(
    "keeps a circle connected while one paused Slack peer remains",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([
          {
            id: "host",
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
          },
          { id: "slack", kind: "slack", role: "peer", status: "paused" },
        ]);

        expect(yield* connectedAmong([ALL_HANDS_TEAM_ID])).toStrictEqual([ALL_HANDS_TEAM_ID]);
        expect(yield* connectedCirclePeerId(ALL_HANDS_TEAM_ID)).toStrictEqual(Option.some("host"));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "lifts the firewall from the host once no other peer is active or paused",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([
          {
            id: "host",
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
          },
          {
            id: "copy",
            kind: "reintersect",
            role: "peer",
            status: "disconnected",
            teamId: FRENS_TEAM_ID,
          },
          { id: "slack", kind: "slack", role: "peer", status: "revoked" },
          { id: "invited", kind: "slack", role: "peer", status: "invited" },
        ]);

        expect(yield* connectedAmong([ALL_HANDS_TEAM_ID, FRENS_TEAM_ID])).toStrictEqual([]);
        expect(yield* connectedCirclePeerId(ALL_HANDS_TEAM_ID)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops a peer copy once it is disconnected while the host keeps its other peers",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([
          {
            id: "host",
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
          },
          {
            id: "copy",
            kind: "reintersect",
            role: "peer",
            status: "disconnected",
            teamId: FRENS_TEAM_ID,
          },
          { id: "slack", kind: "slack", role: "peer", status: "active" },
        ]);

        expect(yield* connectedAmong([ALL_HANDS_TEAM_ID, FRENS_TEAM_ID])).toStrictEqual([
          ALL_HANDS_TEAM_ID,
        ]);
        expect(yield* connectedCirclePeerId(FRENS_TEAM_ID)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops a peer copy whose host has gone even while its own row is still active",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([
          { id: "host", kind: "reintersect", role: "host", status: "gone" },
          {
            id: "copy",
            kind: "reintersect",
            role: "peer",
            status: "active",
            teamId: FRENS_TEAM_ID,
          },
        ]);

        expect(yield* connectedAmong([FRENS_TEAM_ID])).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("connected circle shared rows", () => {
  it("leave out exactly the delivery policy's local authors", () => {
    const skippedByPolicy = Array.filter(Record.values(ActorKind), (kind) => {
      const decision = deliveryPolicy({
        op: "insert",
        objectKind: "post",
        sourcePeerId: "source",
        source: Option.some({
          internal: false,
          rootAppStreamId: null,
          authorKind: kind,
          rootAuthorKind: kind,
          registeredOriginPeerId: Option.none(),
        }),
      });

      return decision._tag === "skip";
    });

    const expected = Array.sort(skippedByPolicy, Order.string);

    expect(Array.sort(CONNECT_LOCAL_AUTHOR_KINDS, Order.string)).toStrictEqual(expected);
    expect(Array.sort(CONNECT_SHARED_REPLY_WHERE.author.kind.notIn, Order.string)).toStrictEqual(
      expected,
    );
    expect(
      Array.sort(CONNECT_MIRRORED_CHAT_MESSAGE_WHERE.author.kind.notIn, Order.string),
    ).toStrictEqual(expected);
  });
});

const POST_ID = testPostId(0);

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedReplyOptions {
  readonly id: string;
  readonly authorId?: string;
  readonly internal?: boolean;
  readonly repliesToId?: string;
}

const seedReply = ({
  id,
  authorId = BRUNO_MEMBER_ID,
  internal = false,
  repliesToId,
}: SeedReplyOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.create({
      data: { id, postId: POST_ID, content: doc(id), authorId, internal, repliesToId },
    }),
  );

const crosses = (commentId: string | null) => hostCrossesConnection({ postId: POST_ID, commentId });

describe("hostCrossesConnection", () => {
  it.effect(
    "follows the delivery policy for the post and each kind of reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.actor.upsert({
          where: { id: CIRCLE_AGENT_ACTOR_ID },
          create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
          update: {},
        });
        yield* seedReply({ id: "shared" });
        yield* seedReply({ id: "shared-child", repliesToId: "shared" });
        yield* seedReply({ id: "internal", internal: true });
        yield* seedReply({ id: "under-internal", repliesToId: "internal" });
        yield* seedReply({ id: "agent", authorId: CIRCLE_AGENT_ACTOR_ID });
        yield* seedReply({ id: "under-agent", repliesToId: "agent" });

        expect(yield* crosses(null)).toBe(true);
        expect(yield* crosses("shared")).toBe(true);
        expect(yield* crosses("shared-child")).toBe(true);
        expect(yield* crosses("internal")).toBe(false);
        expect(yield* crosses("under-internal")).toBe(false);
        expect(yield* crosses("agent")).toBe(false);
        expect(yield* crosses("under-agent")).toBe(false);

        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: { authorId: CIRCLE_AGENT_ACTOR_ID },
        });

        expect(yield* crosses(null)).toBe(false);
        expect(yield* crosses("shared")).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

const CHAT_POST_ID = "chat-born-conversation";

const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph" }] };

const HOST_PEER: SeedPeer = {
  id: "host",
  kind: "reintersect",
  role: "host",
  status: "active",
  teamId: FRENS_TEAM_ID,
};

const SLACK_PEER: SeedPeer = { id: "slack", kind: "slack", role: "peer", status: "active" };

const PARTNER_PEER: SeedPeer = {
  id: "partner",
  kind: "reintersect",
  role: "peer",
  status: "active",
};

const seedChatConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: CHAT_POST_ID,
      teamId: FRENS_TEAM_ID,
      authorId: CIRCLE_AGENT_ACTOR_ID,
      fromChat: true,
      title: EMPTY_DOC,
      aiGeneratedTitle: "Launch date",
      content: EMPTY_DOC,
    },
  });
});

interface SeedChatMessageOptions {
  readonly id: string;
  readonly authorId?: string;
  readonly internal?: boolean;
  readonly inStream?: boolean;
}

const seedChatMessage = ({
  id,
  authorId = BRUNO_MEMBER_ID,
  internal = false,
  inStream = true,
}: SeedChatMessageOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostComment.create({
      data: {
        id,
        postId: CHAT_POST_ID,
        teamId: FRENS_TEAM_ID,
        content: doc(id),
        authorId,
        internal,
        filing: "machine",
      },
    });
    yield* Effect.when(
      db.circleStreamEntry.create({
        data: { id: `entry-${id}`, teamId: FRENS_TEAM_ID, kind: "message", messageId: id },
      }),
      () => inStream,
    );
  });

const chatCrosses = (commentId: string | null) =>
  hostCrossesConnection({ postId: CHAT_POST_ID, commentId });

describe("hostCrossesConnection for a conversation that came from chat", () => {
  it.effect(
    "crosses once the chat mirror carries one of its messages, and only for those messages",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([HOST_PEER, SLACK_PEER]);
        yield* seedChatConversation;
        yield* seedChatMessage({ id: "internal", internal: true });
        yield* seedChatMessage({ id: "agent", authorId: CIRCLE_AGENT_ACTOR_ID });

        expect(yield* chatCrosses(null)).toBe(false);
        expect(yield* chatCrosses("internal")).toBe(false);

        yield* seedChatMessage({ id: "said" });

        expect(yield* chatCrosses(null)).toBe(true);
        expect(yield* chatCrosses("said")).toBe(true);
        expect(yield* chatCrosses("internal")).toBe(false);
        expect(yield* chatCrosses("agent")).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stays local in a circle with no connection",
    () =>
      Effect.gen(function* () {
        yield* seedChatConversation;
        yield* seedChatMessage({ id: "said" });

        expect(yield* chatCrosses(null)).toBe(false);
        expect(yield* chatCrosses("said")).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "crosses from the host once its partner workspace carries one of its messages",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([HOST_PEER, PARTNER_PEER]);
        yield* seedChatConversation;
        yield* seedChatMessage({ id: "internal", internal: true });

        expect(yield* chatCrosses(null)).toBe(false);

        yield* seedChatMessage({ id: "said" });

        expect(yield* chatCrosses(null)).toBe(true);
        expect(yield* chatCrosses("said")).toBe(true);
        expect(yield* chatCrosses("internal")).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "crosses from the guest workspace to its host",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([
          { id: "host", kind: "reintersect", role: "host", status: "active" },
          { ...HOST_PEER, id: "guest", role: "peer" },
        ]);
        yield* seedChatConversation;
        yield* seedChatMessage({ id: "said" });

        expect(yield* chatCrosses(null)).toBe(true);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stays local while the partner workspace has left",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([HOST_PEER, { ...PARTNER_PEER, status: "disconnected" }]);
        yield* seedChatConversation;
        yield* seedChatMessage({ id: "said" });

        expect(yield* chatCrosses(null)).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stays local when its connection also holds a Discord forum, so nothing mirrors the chat",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([
          HOST_PEER,
          { id: "workspace", kind: "reintersect", role: "peer", status: "active" },
          { id: "left", kind: "slack", role: "peer", status: "disconnected" },
          {
            id: "forum",
            kind: "discord",
            role: "peer",
            status: "active",
            chatChannelKind: "forum",
          },
        ]);
        yield* seedChatConversation;
        yield* seedChatMessage({ id: "said" });

        expect(yield* chatCrosses(null)).toBe(false);
        expect(yield* chatCrosses("said")).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stays local once it holds a person's message the chat never carried",
    () =>
      Effect.gen(function* () {
        yield* seedConnection([HOST_PEER, SLACK_PEER]);
        yield* seedChatConversation;
        yield* seedChatMessage({ id: "said" });

        expect(yield* chatCrosses(null)).toBe(true);

        yield* seedChatMessage({ id: "off-stream", inStream: false });

        expect(yield* chatCrosses(null)).toBe(false);
        expect(yield* chatCrosses("said")).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stays local for an app stream's conversation",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedConnection([HOST_PEER, SLACK_PEER]);
        yield* seedChatConversation;
        yield* seedChatMessage({ id: "said" });
        yield* db.appStream.create({
          data: { id: "deploys", teamId: FRENS_TEAM_ID, name: "Deploys" },
        });
        yield* db.teamMessageBoardPost.update({
          where: { id: CHAT_POST_ID },
          data: { appStreamId: "deploys" },
        });

        expect(yield* chatCrosses(null)).toBe(false);
        expect(yield* chatCrosses("said")).toBe(false);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

const CIRCLE_SCOPE_KEY = scopeKey({
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: FRENS_TEAM_ID,
});

interface SeedMemoryOptions {
  readonly id: string;
  readonly sourceKinds: ReadonlyArray<"connector" | "manual">;
}

const seedMemory = ({ id, sourceKinds }: SeedMemoryOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemory.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: "circle",
        scopeKey: CIRCLE_SCOPE_KEY,
        teamId: FRENS_TEAM_ID,
        kind: "knowledge",
        text: id,
        contentHash: id,
        extractionVersion: "test",
        provenance: {
          create: Array.map(sourceKinds, (sourceKind, index) => ({
            sourceKind,
            sourceKey: `${sourceKind}:${id}:${index}`,
            observedAt: new Date("2026-09-01T00:00:00.000Z"),
          })),
        },
      },
      select: { id: true },
    }),
  );

describe("crossableMemoryIds", () => {
  it.effect(
    "drops memories that only connector syncs support",
    () =>
      Effect.gen(function* () {
        yield* seedMemory({ id: "connector-only", sourceKinds: ["connector"] });
        yield* seedMemory({ id: "connector-and-manual", sourceKinds: ["connector", "manual"] });
        yield* seedMemory({ id: "manual-only", sourceKinds: ["manual"] });

        const kept = yield* crossableMemoryIds([
          "connector-only",
          "connector-and-manual",
          "manual-only",
        ]);

        expect(Array.sort(HashSet.toValues(kept), Order.string)).toStrictEqual([
          "connector-and-manual",
          "manual-only",
        ]);
        expect(HashSet.size(yield* crossableMemoryIds([]))).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
