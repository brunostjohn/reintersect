import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { callClientMutators } from "#mutations/calls";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const DAY_MS = 86_400_000;

const READ_ONLY = Exit.fail(new ConnectCircleReadOnlyError());

const connectAllHandsAsPeer = Effect.fn("test.connectAllHandsAsPeer")(function* (
  status: "active" | "disconnected",
) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status,
      teamId: ALL_HANDS_TEAM_ID,
      displayName: "Acme",
    },
  });
});

const seedLiveMirror = Effect.fn("test.seedLiveMirror")(function* () {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });
  const originPeer = yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "host",
      status: "active",
      displayName: "Rocicorp",
    },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status: "active",
      teamId: ALL_HANDS_TEAM_ID,
      displayName: "Acme",
    },
  });
  yield* db.connectCallMirror.create({
    data: {
      id: createId(),
      originPeerId: originPeer.id,
      originCallId: createId(),
      organizationId: REINTERSECT_ORG_ID,
      teamId: ALL_HANDS_TEAM_ID,
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      originWorkspaceName: "Rocicorp",
      status: "live",
      startedAt: new Date(),
    },
  });
});

const instantArgs = (callId: string) => ({
  callId,
  postId: ALL_HANDS_DISCUSSION_POST_ID,
  teamId: ALL_HANDS_TEAM_ID,
  mode: "instant" as const,
  scheduledFor: null,
  invitees: [],
  inviteEmails: [],
});

const seedCalls = Effect.fn("test.seedCalls")(function* () {
  const db = yield* PrismaService;

  const scheduledId = createId();
  const endedId = createId();
  const fabiaParticipantId = createId();
  const scheduledFor = Date.now() + DAY_MS;

  yield* runMutator(callClientMutators.create, { args: instantArgs(endedId), ctx: brunoCtx });
  yield* db.call.update({ where: { id: endedId }, data: { status: "ended" } });
  yield* runMutator(callClientMutators.create, {
    args: {
      ...instantArgs(scheduledId),
      mode: "scheduled",
      scheduledFor,
      invitees: [{ participantId: fabiaParticipantId, memberId: FABIA_MEMBER_ID }],
    },
    ctx: brunoCtx,
  });

  return { endedId, fabiaParticipantId, scheduledFor, scheduledId };
});

interface CallWritesOptions {
  readonly newCallId: string;
  readonly scheduledId: string;
  readonly scheduledFor: number;
  readonly endedId: string;
}

const callWrites = ({ newCallId, scheduledId, scheduledFor, endedId }: CallWritesOptions) =>
  Effect.all({
    create: runMutator(callClientMutators.create, {
      args: instantArgs(newCallId),
      ctx: brunoCtx,
    }).pipe(Effect.exit),
    invite: runMutator(callClientMutators.invite, {
      args: {
        callId: scheduledId,
        members: [],
        emails: [{ inviteId: createId(), email: "guest@example.com" }],
      },
      ctx: brunoCtx,
    }).pipe(Effect.exit),
    rename: runMutator(callClientMutators.rename, {
      args: { callId: scheduledId, title: "Pricing review" },
      ctx: brunoCtx,
    }).pipe(Effect.exit),
    rsvp: runMutator(callClientMutators.rsvp, {
      args: { callId: scheduledId, response: "going" },
      ctx: fabiaCtx,
    }).pipe(Effect.exit),
    reschedule: runMutator(callClientMutators.reschedule, {
      args: {
        callId: scheduledId,
        eventId: createUlid(Date.now()),
        scheduledFor: scheduledFor + DAY_MS,
      },
      ctx: brunoCtx,
    }).pipe(Effect.exit),
    shareRecap: runMutator(callClientMutators.shareRecap, {
      args: { callId: endedId, token: createId() },
      ctx: brunoCtx,
    }).pipe(Effect.exit),
  });

describe("[zero.client] call writes in connected circles", () => {
  it.effect(
    "refuses every call write except cancel in a disconnected peer circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { endedId, fabiaParticipantId, scheduledFor, scheduledId } = yield* seedCalls();
        const newCallId = createId();

        yield* connectAllHandsAsPeer("disconnected");

        const results = yield* callWrites({ newCallId, scheduledId, scheduledFor, endedId });

        expect(results).toStrictEqual({
          create: READ_ONLY,
          invite: READ_ONLY,
          rename: READ_ONLY,
          rsvp: READ_ONLY,
          reschedule: READ_ONLY,
          shareRecap: READ_ONLY,
        });
        expect(yield* db.call.findUnique({ where: { id: newCallId } })).toBeNull();
        expect(yield* db.callInvite.count({ where: { callId: scheduledId } })).toBe(0);
        expect(yield* db.call.findUniqueOrThrow({ where: { id: scheduledId } })).toMatchObject({
          status: "scheduled",
          title: null,
          scheduledFor: new Date(scheduledFor),
          scheduleSequence: 0,
        });
        expect(
          (yield* db.callParticipant.findUniqueOrThrow({ where: { id: fabiaParticipantId } })).rsvp,
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "still lets the organizer cancel a scheduled call in a disconnected peer circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { scheduledId } = yield* seedCalls();

        yield* connectAllHandsAsPeer("disconnected");

        const result = yield* runMutator(callClientMutators.cancel, {
          args: { callId: scheduledId },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect((yield* db.call.findUniqueOrThrow({ where: { id: scheduledId } })).status).toBe(
          "cancelled",
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "still lets a member stop sharing a recap in a disconnected peer circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { endedId } = yield* seedCalls();

        yield* db.call.update({
          where: { id: endedId },
          data: {
            recapShareToken: createId(),
            recapSharedAt: new Date(),
            recapSharedById: BRUNO_MEMBER_ID,
          },
        });
        yield* connectAllHandsAsPeer("disconnected");

        const result = yield* runMutator(callClientMutators.unshareRecap, {
          args: { callId: endedId },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.call.findUniqueOrThrow({ where: { id: endedId } })).toMatchObject({
          recapShareToken: null,
          recapSharedAt: null,
          recapSharedById: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps every call write available in an active peer circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const { endedId, scheduledFor, scheduledId } = yield* seedCalls();
        const newCallId = createId();

        yield* connectAllHandsAsPeer("active");

        const results = yield* callWrites({ newCallId, scheduledId, scheduledFor, endedId });

        expect(results).toStrictEqual({
          create: Exit.succeed(undefined),
          invite: Exit.succeed(undefined),
          rename: Exit.succeed(undefined),
          rsvp: Exit.succeed(undefined),
          reschedule: Exit.succeed(undefined),
          shareRecap: Exit.succeed(undefined),
        });
        expect(yield* db.call.findUnique({ where: { id: newCallId } })).not.toBeNull();
        expect(yield* db.call.findUniqueOrThrow({ where: { id: scheduledId } })).toMatchObject({
          status: "scheduled",
          title: "Pricing review",
          scheduledFor: new Date(scheduledFor + DAY_MS),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "starts no second call while the conversation has a live mirrored call",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const newCallId = createId();

        yield* seedLiveMirror();

        const result = yield* runMutator(callClientMutators.create, {
          args: instantArgs(newCallId),
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.call.findUnique({ where: { id: newCallId } })).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
