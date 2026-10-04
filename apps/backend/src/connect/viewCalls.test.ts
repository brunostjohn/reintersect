import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { connectCallRecapPath, connectConversationUrl } from "@reintersect/effect/schema";
import { appUrl, shareUrl } from "@reintersect/effect/utils";
import { Array, DateTime, Effect, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedHostCircle, seedReintersectPeer } from "./testFixtures";
import { loadViewConversation } from "./view";
import {
  mirrorPerson,
  seedCallEvent,
  seedCallParticipant,
  seedExternalActor,
  seedViewCall,
  seedViewMirror,
} from "./viewCallFixtures";
import { loadViewReplies } from "./viewReplies";
import { minutesAfterBase, seedConnection, seedPost, seedReply } from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const seedCalls = Effect.gen(function* () {
  const link = yield* seedConnection;
  const originPeerId = yield* seedReintersectPeer(link.connectionId);

  const post = yield* seedPost({
    teamId: link.teamId,
    authorId: BRUNO_MEMBER_ID,
    title: "Launch plan",
    createdAt: minutesAfterBase(0),
  });
  const hostCall = yield* seedViewCall({
    teamId: link.teamId,
    postId: post.id,
    status: "ended",
    createdAt: minutesAfterBase(1),
    summarized: true,
  });
  const greta = yield* seedCallParticipant({
    callId: hostCall.id,
    kind: "guest",
    guestName: "Greta",
    at: minutesAfterBase(2),
    joined: true,
  });

  yield* seedCallParticipant({
    callId: hostCall.id,
    kind: "member",
    memberId: BRUNO_MEMBER_ID,
    at: minutesAfterBase(1),
    joined: true,
  });
  yield* seedCallParticipant({
    callId: hostCall.id,
    kind: "member",
    memberId: FABIA_MEMBER_ID,
    at: minutesAfterBase(3),
    joined: false,
    invited: true,
  });
  yield* seedCallParticipant({
    callId: hostCall.id,
    kind: "agent",
    at: minutesAfterBase(4),
    joined: true,
  });

  const originCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
  const originPost = yield* seedPost({
    teamId: originCircleId,
    authorId: BRUNO_MEMBER_ID,
    title: "Partner sync",
    createdAt: minutesAfterBase(0),
  });
  const originCall = yield* seedViewCall({
    teamId: originCircleId,
    postId: originPost.id,
    status: "scheduled",
    createdAt: minutesAfterBase(5),
  });
  const dana = yield* seedExternalActor({
    sourcePeerId: originPeerId,
    name: "Dana",
    workspaceName: "Sandbox",
  });
  const mirror = yield* seedViewMirror({
    teamId: link.teamId,
    postId: post.id,
    originPeerId,
    originCallId: originCall.id,
    status: "scheduled",
    createdAt: minutesAfterBase(5),
    people: [
      mirrorPerson({
        key: dana.id,
        kind: "external",
        name: "Dana",
        actorId: dana.id,
        workspaceName: "Sandbox",
        joined: false,
        invited: true,
        rsvp: "going",
      }),
      mirrorPerson({
        key: BRUNO_MEMBER_ID,
        kind: "local",
        name: "Bruno",
        actorId: BRUNO_MEMBER_ID,
        joined: false,
      }),
      mirrorPerson({ key: "guest:origin-sam", kind: "guest", name: "Sam", joined: false }),
    ],
  });
  const cancelled = yield* seedViewCall({
    teamId: link.teamId,
    postId: post.id,
    status: "cancelled",
    createdAt: minutesAfterBase(6),
  });

  return {
    ...link,
    originPeerId,
    postId: post.id,
    hostCall,
    greta,
    originCall,
    originCircleId,
    originPostId: originPost.id,
    dana,
    mirror,
    cancelled,
  };
});

describe("connect view calls", () => {
  it.effect("lists a conversation's calls newest first with people, summary and links", () =>
    Effect.gen(function* () {
      const seeded = yield* seedCalls;
      const { connectionId, key, postId, hostCall, originCall } = seeded;

      const conversation = yield* loadViewConversation({ connectionId, key, postId });
      const host = conversation.resources.calls[hostCall.id];
      const mirrored = conversation.resources.calls[originCall.id];

      expect(conversation.callIds).toStrictEqual([originCall.id, hostCall.id]);
      expect(Object.keys(conversation.resources.calls).sort()).toStrictEqual(
        [originCall.id, hostCall.id].sort(),
      );
      expect(host).toMatchObject({
        id: hostCall.id,
        postId,
        status: "ended",
        workspaceName: "Reintersect",
        durationSeconds: 42 * 60,
        detached: false,
        joinUrl: null,
        recapPath: connectCallRecapPath({ connectionId, key, postId, callId: hostCall.id }),
      });
      expect(host?.summary?.headline).toBe("Launch moves to Thursday");
      expect(
        Array.map(host?.people ?? [], ({ kind, key: personKey, handle, joined, invited }) => [
          kind,
          personKey,
          handle,
          joined,
          invited,
        ]),
      ).toStrictEqual([
        ["actor", BRUNO_MEMBER_ID, "m1", true, false],
        ["guest", `guest:${seeded.greta.id}`, "g1", true, false],
        ["actor", FABIA_MEMBER_ID, null, false, true],
      ]);
      expect(mirrored).toMatchObject({
        id: originCall.id,
        postId,
        status: "scheduled",
        workspaceName: "Sandbox",
        summary: null,
        recapPath: null,
        detached: false,
        joinUrl: new URL(`/call/${originCall.shareToken}`, appUrl).toString(),
      });
      expect(mirrored?.people).toMatchObject([
        {
          kind: "actor",
          key: seeded.dana.id,
          invited: true,
          rsvp: "going",
          actor: { id: seeded.dana.id, kind: "external" },
        },
        { kind: "actor", key: BRUNO_MEMBER_ID, actor: { id: BRUNO_MEMBER_ID, kind: "member" } },
        { kind: "guest", key: "guest:origin-sam", name: "Sam" },
      ]);
      expect(JSON.stringify(conversation)).not.toContain(hostCall.shareToken);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("names a host call's guests once they join and keeps invites and answers home", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
      });
      const call = yield* seedViewCall({
        teamId,
        postId: post.id,
        status: "live",
        createdAt: minutesAfterBase(1),
      });
      const greta = yield* seedCallParticipant({
        callId: call.id,
        kind: "guest",
        guestName: "Greta",
        at: minutesAfterBase(2),
        joined: true,
        invited: true,
      });

      yield* seedCallParticipant({
        callId: call.id,
        kind: "guest",
        guestName: "Ivy",
        at: minutesAfterBase(2),
        joined: false,
        invited: true,
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const people = conversation.resources.calls[call.id]?.people ?? [];

      expect(people).toHaveLength(1);
      expect(people[0]).toMatchObject({
        kind: "guest",
        key: `guest:${greta.id}`,
        name: "Greta",
        joined: true,
        invited: false,
        rsvp: null,
      });
      expect(JSON.stringify(conversation)).not.toContain("Ivy");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("detaches a mirror whose origin workspace left and drops its join link", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, postId, originPeerId, originCall } = yield* seedCalls;

      yield* db.teamConnectionPeer.update({
        where: { id: originPeerId },
        data: { status: "disconnected" },
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId });

      expect(conversation.resources.calls[originCall.id]).toMatchObject({
        detached: true,
        joinUrl: null,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("detaches calls and drops the join link once the Slack link has ended", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, key, postId, slackPeerId, originCall } = yield* seedCalls;

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { status: "disconnected" },
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId });

      expect(conversation.resources.calls[originCall.id]).toMatchObject({
        detached: true,
        joinUrl: null,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows call events with their origin call and hides cancelled calls", () =>
    Effect.gen(function* () {
      const { connectionId, key, postId, hostCall, originCall, mirror, dana, cancelled } =
        yield* seedCalls;

      yield* seedCallEvent({
        postId,
        kind: "callStarted",
        createdAt: minutesAfterBase(7),
        link: { callId: hostCall.id, actorMemberId: BRUNO_MEMBER_ID },
      });
      yield* seedCallEvent({
        postId,
        kind: "callMoved",
        createdAt: minutesAfterBase(8),
        link: { callMirrorId: mirror.id, actorId: dana.id, callScheduledFor: minutesAfterBase(90) },
      });
      yield* seedCallEvent({
        postId,
        kind: "callMoved",
        createdAt: minutesAfterBase(9),
        link: { callId: cancelled.id, actorMemberId: BRUNO_MEMBER_ID },
      });

      const page = yield* loadViewReplies({
        connectionId,
        key,
        postId,
        request: ViewWindowRequest.Head(),
        limit: 10,
      });

      expect(page.items).toMatchObject([
        {
          kind: "event",
          eventKind: "callStarted",
          callId: hostCall.id,
          callScheduledFor: null,
          actor: { id: BRUNO_MEMBER_ID },
        },
        {
          kind: "event",
          eventKind: "callMoved",
          callId: originCall.id,
          callScheduledFor: DateTime.unsafeMake(minutesAfterBase(90)),
          actor: { id: dana.id, kind: "external" },
        },
      ]);
      expect(Object.keys(page.resources.calls).sort()).toStrictEqual(
        [hostCall.id, originCall.id].sort(),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("points quotes and references of visible calls at the origin call", () =>
    Effect.gen(function* () {
      const seeded = yield* seedCalls;
      const { connectionId, key, postId, mirror, originCall } = seeded;

      const privateCall = yield* seedViewCall({
        teamId: seeded.originCircleId,
        postId: seeded.originPostId,
        status: "ended",
        createdAt: minutesAfterBase(2),
      });
      const anchor = { exact: "Northwind", prefix: "", suffix: "", start: 0 };
      const excerpt = [{ type: "paragraph", content: [{ type: "text", text: "Northwind" }] }];

      yield* seedReply({
        postId,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(10),
        text: "",
        content: {
          type: "doc",
          content: [
            {
              type: "quote",
              attrs: {
                source: {
                  kind: "callSummary",
                  id: mirror.id,
                  postId,
                  teamSlug: "launch",
                  target: { _tag: "overview" },
                },
                anchor,
              },
              content: excerpt,
            },
            {
              type: "paragraph",
              content: [
                {
                  type: "externalReference",
                  attrs: {
                    provider: "reintersect",
                    identifier: `call:${mirror.id}`,
                    url: `${appUrl}/circles/launch/conversation/${postId}/call/${mirror.id}/summary`,
                    title: "Partner sync",
                  },
                },
              ],
            },
            {
              type: "quote",
              attrs: {
                source: {
                  kind: "callSummary",
                  id: privateCall.id,
                  postId: seeded.originPostId,
                  teamSlug: "secret",
                  target: { _tag: "overview" },
                },
                anchor,
              },
              content: [{ type: "paragraph", content: [{ type: "text", text: "Acquisition" }] }],
            },
          ],
        },
      });

      const page = yield* loadViewReplies({
        connectionId,
        key,
        postId,
        request: ViewWindowRequest.Head(),
        limit: 10,
      });
      const reply = Array.findFirst(page.items, (item) => item.kind === "reply");

      expect(reply).toMatchObject({
        _tag: "Some",
        value: {
          content: {
            content: [
              { type: "quote", attrs: { source: { kind: "callSummary", id: originCall.id } } },
              {
                type: "paragraph",
                content: [
                  {
                    type: "externalReference",
                    attrs: {
                      identifier: `call:${originCall.id}`,
                      url: `${connectConversationUrl({ shareUrl, connectionId, key, postId })}#call-${originCall.id}`,
                    },
                  },
                ],
              },
              {
                type: "blockquote",
                content: [
                  {
                    type: "paragraph",
                    content: [
                      { type: "text", text: "A quote from a call that is not shared here" },
                    ],
                  },
                ],
              },
            ],
          },
        },
      });
      expect(Object.keys(page.resources.calls)).toStrictEqual([originCall.id]);
      expect(JSON.stringify(page)).not.toContain("Acquisition");
      expect(JSON.stringify(page)).not.toContain(privateCall.id);
    }).pipe(Effect.provide(TestLayer)),
  );
});
