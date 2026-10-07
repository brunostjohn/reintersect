import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, HashMap, HashSet } from "effect";
import { loadSharedScope } from "#connect/sharedScope";
import {
  CONNECTION_ID,
  HOST_PEER_ID,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";

const HOST_TEAM_ID = "connect-host-team";
const PEER_TEAM_ID = "connect-peer-team";
const HOST_POST_ID = "scope-host-post";
const PEER_POST_ID = "scope-peer-post";
const CALL_ID = "scope-call";
const MIRROR_ID = "scope-call-mirror";
const UNSENT_CALL_ID = "scope-call-unsent";
const RETRACTED_CALL_ID = "scope-call-retracted";
const PRIVATE_CALL_ID = "scope-call-private";
const CALL_TITLE = "Pricing review";

const TestLayer = createAllDbsLayer({ seed: true });

const titleDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const summaryQuote = (callId: string, postId: string, teamSlug: string): JSONContent => ({
  type: "quote",
  attrs: {
    source: { kind: "callSummary", id: callId, postId, teamSlug, target: { _tag: "overview" } },
    anchor: { exact: "Northwind", prefix: "", suffix: "", start: 0 },
  },
  content: [{ type: "paragraph", content: [{ type: "text", text: "Northwind" }] }],
});

const callReference = (callId: string): JSONContent => ({
  type: "externalReference",
  attrs: {
    provider: "reintersect",
    identifier: `call:${callId}`,
    url: `https://app.reintersect.com/circles/x/conversation/p/call/${callId}/summary`,
    title: CALL_TITLE,
  },
});

const seedPost = (id: string, teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.create({
      data: {
        id,
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: titleDocument("Launch plan"),
        content: titleDocument("Launch plan"),
      },
    }),
  );

const seedCall = (id: string, teamId: string, postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.call.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        teamId,
        postId,
        createdById: BRUNO_MEMBER_ID,
        status: "ended",
        title: CALL_TITLE,
        shareToken: `${id}-share`,
        roomName: `room-${id}`,
      },
    }),
  );

interface CallObjectOptions {
  readonly callId: string;
  readonly postObjectId: string;
  readonly retractedAt?: Date;
}

const seedCallObject = ({ callId, postObjectId, retractedAt }: CallObjectOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectObject.create({
      data: {
        connectionId: CONNECTION_ID,
        originPeerId: HOST_PEER_ID,
        originRowId: callId,
        kind: "call",
        rootObjectId: postObjectId,
        parentObjectId: postObjectId,
        retractedAt,
      },
    }),
  );

const seedSharedCall = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedConnection;
  yield* seedPost(HOST_POST_ID, HOST_TEAM_ID);
  yield* seedPost(PEER_POST_ID, PEER_TEAM_ID);
  yield* seedCall(CALL_ID, HOST_TEAM_ID, HOST_POST_ID);
  yield* seedCall(UNSENT_CALL_ID, HOST_TEAM_ID, HOST_POST_ID);
  yield* seedCall(RETRACTED_CALL_ID, HOST_TEAM_ID, HOST_POST_ID);
  yield* seedCall(PRIVATE_CALL_ID, PEER_TEAM_ID, PEER_POST_ID);
  yield* db.connectCallMirror.create({
    data: {
      id: MIRROR_ID,
      originPeerId: HOST_PEER_ID,
      originCallId: CALL_ID,
      organizationId: REINTERSECT_ORG_ID,
      teamId: PEER_TEAM_ID,
      postId: PEER_POST_ID,
      originWorkspaceName: "Reintersect",
      status: "ended",
      title: CALL_TITLE,
    },
  });

  const postObject = yield* db.connectObject.create({
    data: {
      connectionId: CONNECTION_ID,
      originPeerId: HOST_PEER_ID,
      originRowId: HOST_POST_ID,
      kind: "post",
    },
  });
  const callObject = yield* seedCallObject({ callId: CALL_ID, postObjectId: postObject.id });
  const retracted = yield* seedCallObject({
    callId: RETRACTED_CALL_ID,
    postObjectId: postObject.id,
    retractedAt: new Date(),
  });

  yield* seedCallObject({ callId: UNSENT_CALL_ID, postObjectId: postObject.id });
  yield* db.connectReplica.createMany({
    data: [
      { objectId: postObject.id, peerId: HOST_PEER_ID, postId: HOST_POST_ID },
      { objectId: postObject.id, peerId: TARGET_PEER_ID, postId: PEER_POST_ID },
      { objectId: postObject.id, peerId: SLACK_PEER_ID, chatMessageId: "1.1" },
      { objectId: callObject.id, peerId: TARGET_PEER_ID, callMirrorId: MIRROR_ID },
      { objectId: callObject.id, peerId: SLACK_PEER_ID, chatMessageId: "2.2" },
      { objectId: retracted.id, peerId: SLACK_PEER_ID, chatMessageId: "3.3", state: "retracted" },
    ],
  });
});

const hostPeer = { id: HOST_PEER_ID, teamId: HOST_TEAM_ID };

const hostDocument = {
  type: "doc",
  content: [
    summaryQuote(CALL_ID, HOST_POST_ID, HOST_TEAM_ID),
    summaryQuote(UNSENT_CALL_ID, HOST_POST_ID, HOST_TEAM_ID),
    summaryQuote(RETRACTED_CALL_ID, HOST_POST_ID, HOST_TEAM_ID),
    summaryQuote(PRIVATE_CALL_ID, PEER_POST_ID, PEER_TEAM_ID),
    { type: "paragraph", content: [callReference(CALL_ID)] },
  ],
};

describe("loadSharedScope calls", () => {
  it.effect("maps a crossed call to the target's mirror, post and circle", () =>
    Effect.gen(function* () {
      yield* seedSharedCall;

      const scope = yield* loadSharedScope({
        sourcePeer: hostPeer,
        targetPeerId: TARGET_PEER_ID,
        documents: [hostDocument],
      });

      expect(HashMap.toEntries(scope.calls)).toStrictEqual([
        [
          CALL_ID,
          { callId: MIRROR_ID, postId: PEER_POST_ID, teamSlug: PEER_TEAM_ID, title: CALL_TITLE },
        ],
      ]);
      expect(HashSet.size(scope.sharedIds)).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps the written ids for Slack once the call card is live there", () =>
    Effect.gen(function* () {
      yield* seedSharedCall;

      const scope = yield* loadSharedScope({
        sourcePeer: hostPeer,
        targetPeerId: SLACK_PEER_ID,
        documents: [hostDocument],
      });

      expect(HashMap.toEntries(scope.calls)).toStrictEqual([
        [
          CALL_ID,
          { callId: CALL_ID, postId: HOST_POST_ID, teamSlug: HOST_TEAM_ID, title: CALL_TITLE },
        ],
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("anchors a peer's mirrored call at its origin call for Slack", () =>
    Effect.gen(function* () {
      yield* seedSharedCall;

      const scope = yield* loadSharedScope({
        sourcePeer: { id: TARGET_PEER_ID, teamId: PEER_TEAM_ID },
        targetPeerId: SLACK_PEER_ID,
        documents: [
          {
            type: "doc",
            content: [
              summaryQuote(MIRROR_ID, PEER_POST_ID, PEER_TEAM_ID),
              { type: "paragraph", content: [callReference(MIRROR_ID)] },
            ],
          },
        ],
      });

      expect(HashMap.toEntries(scope.calls)).toStrictEqual([
        [
          MIRROR_ID,
          { callId: CALL_ID, postId: PEER_POST_ID, teamSlug: PEER_TEAM_ID, title: CALL_TITLE },
        ],
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("maps a quoted mirror back to the origin call when the origin is the target", () =>
    Effect.gen(function* () {
      yield* seedSharedCall;

      const scope = yield* loadSharedScope({
        sourcePeer: { id: TARGET_PEER_ID, teamId: PEER_TEAM_ID },
        targetPeerId: HOST_PEER_ID,
        documents: [
          {
            type: "doc",
            content: [
              summaryQuote(MIRROR_ID, PEER_POST_ID, PEER_TEAM_ID),
              summaryQuote(PRIVATE_CALL_ID, PEER_POST_ID, PEER_TEAM_ID),
            ],
          },
        ],
      });

      expect(HashMap.toEntries(scope.calls)).toStrictEqual([
        [
          MIRROR_ID,
          { callId: CALL_ID, postId: HOST_POST_ID, teamSlug: HOST_TEAM_ID, title: CALL_TITLE },
        ],
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("returns no calls for a document without call quotes or references", () =>
    Effect.gen(function* () {
      yield* seedSharedCall;

      const scope = yield* loadSharedScope({
        sourcePeer: hostPeer,
        targetPeerId: TARGET_PEER_ID,
        documents: [titleDocument("No calls here")],
      });

      expect(HashMap.size(scope.calls)).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );
});
