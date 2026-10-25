import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Either, Exit, Option, Schema } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { CallNotScheduledError, CreateCallArgsSchema, callClientMutators } from "#mutations/calls";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };
const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };
const austinCtx = { memberId: AUSTIN_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: AUSTIN_USER_ID };

const instantArgs = (callId: string) => ({
  callId,
  postId: ALL_HANDS_DISCUSSION_POST_ID,
  teamId: ALL_HANDS_TEAM_ID,
  mode: "instant" as const,
  scheduledFor: null,
  invitees: [],
  inviteEmails: [],
});

const createInstantCall = (callId: string) =>
  runMutator(callClientMutators.create, { args: instantArgs(callId), ctx: brunoCtx });

describe("[zero.client] calls.create", () => {
  it.effect(
    "starts one instant call per conversation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const firstId = createId();

        yield* createInstantCall(firstId);
        const second = yield* createInstantCall(createId()).pipe(Effect.exit);

        const calls = yield* db.call.findMany({ where: { postId: ALL_HANDS_DISCUSSION_POST_ID } });

        expect(second).toStrictEqual(Exit.succeed(undefined));
        expect(calls.map(({ id }) => id)).toStrictEqual([firstId]);
        expect(calls[0]?.status).toBe("scheduled");
        expect(calls[0]?.scheduledFor).toBeNull();
        expect(calls[0]?.roomName).toBe(`call_${firstId}`);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "schedules a call with invited circle members",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();
        const fabiaParticipantId = createId();
        const austinParticipantId = createId();
        const scheduledFor = Date.now() + 86_400_000;

        yield* runMutator(callClientMutators.create, {
          args: {
            ...instantArgs(callId),
            mode: "scheduled",
            scheduledFor,
            durationMinutes: 30,
            timeZone: "Europe/London",
            note: "  Planning  ",
            invitees: [
              { participantId: fabiaParticipantId, memberId: FABIA_MEMBER_ID },
              { participantId: austinParticipantId, memberId: AUSTIN_MEMBER_ID },
            ],
            inviteEmails: [" Guest@Example.com "],
          },
          ctx: brunoCtx,
        });

        const call = yield* db.call
          .findUnique({ where: { id: callId }, include: { participants: true, invites: true } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(call.scheduledFor?.getTime()).toBe(scheduledFor);
        expect(call.note).toBe("Planning");
        expect(call.invites).toStrictEqual([]);
        expect(
          call.participants.map(({ id, identity, kind }) => ({ id, identity, kind })),
        ).toStrictEqual(
          expect.arrayContaining([
            { id: fabiaParticipantId, identity: `member:${FABIA_MEMBER_ID}`, kind: "member" },
            { id: austinParticipantId, identity: `member:${AUSTIN_MEMBER_ID}`, kind: "member" },
          ]),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "starts a room meeting and keeps ordinary calls as calls",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();

        yield* runMutator(callClientMutators.create, {
          args: { ...instantArgs(callId), origin: "room" },
          ctx: brunoCtx,
        });

        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(call).toMatchObject({ origin: "room", speakerRevision: 0, status: "scheduled" });
        expect(
          Either.isLeft(
            Schema.decodeUnknownEither(CreateCallArgsSchema)({
              ...instantArgs(createId()),
              mode: "scheduled",
              scheduledFor: Date.now() + 86_400_000,
              origin: "room",
            }),
          ),
        ).toBe(true);
        expect(
          Schema.decodeUnknownSync(CreateCallArgsSchema)(instantArgs(createId())).origin,
        ).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a scheduled start in the past",
    Effect.fn(
      function* () {
        const result = yield* runMutator(callClientMutators.create, {
          args: { ...instantArgs(createId()), mode: "scheduled", scheduledFor: 1 },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "A scheduled call must start in the future",
              argumentName: "scheduledFor",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] calls.cancel", () => {
  it.effect(
    "rejects a plain member who did not create the call",
    Effect.fn(
      function* () {
        const callId = createId();

        yield* createInstantCall(callId);
        const result = yield* runMutator(callClientMutators.cancel, {
          args: { callId },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only the organizer or a circle admin can cancel this call",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets the creator and a circle admin cancel a scheduled call once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const creatorCallId = createId();
        const adminCallId = createId();

        yield* createInstantCall(creatorCallId);
        yield* runMutator(callClientMutators.cancel, {
          args: { callId: creatorCallId },
          ctx: brunoCtx,
        });
        yield* createInstantCall(adminCallId);
        yield* runMutator(callClientMutators.cancel, {
          args: { callId: adminCallId },
          ctx: austinCtx,
        });
        const repeated = yield* runMutator(callClientMutators.cancel, {
          args: { callId: adminCallId },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        const calls = yield* db.call.findMany({
          where: { id: { in: [creatorCallId, adminCallId] } },
        });

        expect(calls.map(({ status }) => status)).toStrictEqual(["cancelled", "cancelled"]);
        expect(repeated).toStrictEqual(
          Exit.fail(new CallNotScheduledError({ callId: adminCallId })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const scheduleWithFabia = (callId: string, participantId: string) =>
  runMutator(callClientMutators.create, {
    args: {
      ...instantArgs(callId),
      mode: "scheduled",
      scheduledFor: Date.now() + 86_400_000,
      title: "  Launch review  ",
      invitees: [{ participantId, memberId: FABIA_MEMBER_ID }],
    },
    ctx: brunoCtx,
  });

describe("[zero.client] calls.rename", () => {
  it.effect(
    "stores a trimmed title at creation and lets the creator and a circle admin rename or clear it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();

        yield* scheduleWithFabia(callId, createId());
        const created = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        yield* runMutator(callClientMutators.rename, {
          args: { callId, title: " Pricing review " },
          ctx: austinCtx,
        });
        const renamed = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        yield* runMutator(callClientMutators.rename, {
          args: { callId, title: "  " },
          ctx: brunoCtx,
        });
        const cleared = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(created.title).toBe("Launch review");
        expect(renamed.title).toBe("Pricing review");
        expect(cleared.title).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a plain member and a cancelled call",
    Effect.fn(
      function* () {
        const callId = createId();

        yield* createInstantCall(callId);
        const byMember = yield* runMutator(callClientMutators.rename, {
          args: { callId, title: "Mine now" },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        yield* runMutator(callClientMutators.cancel, { args: { callId }, ctx: brunoCtx });
        const cancelled = yield* runMutator(callClientMutators.rename, {
          args: { callId, title: "Too late" },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(byMember).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only the organizer or a circle admin can rename this call",
            }),
          ),
        );
        expect(cancelled).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "A cancelled call can't be renamed" })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] calls.rsvp", () => {
  it.effect(
    "records an invited member's own answer from the app",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();
        const participantId = createId();

        yield* scheduleWithFabia(callId, participantId);
        yield* runMutator(callClientMutators.rsvp, {
          args: { callId, response: "maybe" },
          ctx: fabiaCtx,
        });
        yield* runMutator(callClientMutators.rsvp, {
          args: { callId, response: "going" },
          ctx: fabiaCtx,
        });

        const participant = yield* db.callParticipant.findUniqueOrThrow({
          where: { id: participantId },
        });

        expect(participant.rsvp).toBe("going");
        expect(participant.rsvpSource).toBe("app");
        expect(participant.rsvpAt).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a member who was not invited and a call that is no longer scheduled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();

        yield* scheduleWithFabia(callId, createId());
        const uninvited = yield* runMutator(callClientMutators.rsvp, {
          args: { callId, response: "going" },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        yield* db.call.update({ where: { id: callId }, data: { status: "live" } });
        const live = yield* runMutator(callClientMutators.rsvp, {
          args: { callId, response: "declined" },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(uninvited).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Only invited members can answer this invitation" }),
          ),
        );
        expect(live).toStrictEqual(Exit.fail(new CallNotScheduledError({ callId })));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] calls.invite", () => {
  it.effect(
    "lets any circle member invite more members and guests, skipping anyone already invited",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();
        const fabiaParticipantId = createId();
        const inviteId = createId();

        yield* scheduleWithFabia(callId, fabiaParticipantId);
        yield* runMutator(callClientMutators.invite, {
          args: {
            callId,
            members: [
              { participantId: createId(), memberId: FABIA_MEMBER_ID },
              { participantId: createId(), memberId: AUSTIN_MEMBER_ID },
            ],
            emails: [{ inviteId, email: " Guest@Example.com " }],
          },
          ctx: fabiaCtx,
        });
        yield* runMutator(callClientMutators.invite, {
          args: {
            callId,
            members: [],
            emails: [{ inviteId: createId(), email: "guest@example.com" }],
          },
          ctx: brunoCtx,
        });

        const call = yield* db.call
          .findUnique({ where: { id: callId }, include: { participants: true, invites: true } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(call.participants).toHaveLength(2);
        expect(
          call.participants.map(({ memberId, kind, invitedAt }) => ({
            memberId,
            kind,
            invited: invitedAt !== null,
          })),
        ).toStrictEqual(
          expect.arrayContaining([
            { memberId: FABIA_MEMBER_ID, kind: "member", invited: true },
            { memberId: AUSTIN_MEMBER_ID, kind: "member", invited: true },
          ]),
        );
        expect(call.participants.find(({ memberId }) => memberId === FABIA_MEMBER_ID)?.id).toBe(
          fabiaParticipantId,
        );
        expect(
          call.invites.map(({ id, email, invitedById }) => ({ id, email, invitedById })),
        ).toStrictEqual([
          { id: inviteId, email: "guest@example.com", invitedById: FABIA_MEMBER_ID },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "invites into a live call and refuses a call that ended",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const callId = createId();
        const participantId = createId();

        yield* createInstantCall(callId);
        yield* db.call.update({ where: { id: callId }, data: { status: "live" } });
        yield* runMutator(callClientMutators.invite, {
          args: { callId, members: [{ participantId, memberId: FABIA_MEMBER_ID }], emails: [] },
          ctx: brunoCtx,
        });

        yield* db.call.update({ where: { id: callId }, data: { status: "ended" } });
        const ended = yield* runMutator(callClientMutators.invite, {
          args: {
            callId,
            members: [],
            emails: [{ inviteId: createId(), email: "late@example.com" }],
          },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        expect(
          yield* db.callParticipant.findUniqueOrThrow({ where: { id: participantId } }),
        ).toMatchObject({ identity: `member:${FABIA_MEMBER_ID}`, kind: "member" });
        expect(ended).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Invites only go out for upcoming or live calls" }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] calls.shareRecap", () => {
  const endedInstantCall = Effect.fn("test.endedInstantCall")(function* () {
    const db = yield* PrismaService;

    const callId = createId();

    yield* createInstantCall(callId);
    yield* db.call.update({ where: { id: callId }, data: { status: "ended" } });

    return callId;
  });

  it.effect(
    "lets any circle member share an ended call's recap once and stop sharing it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = yield* endedInstantCall();
        const token = createId();

        yield* runMutator(callClientMutators.shareRecap, {
          args: { callId, token },
          ctx: fabiaCtx,
        });
        yield* runMutator(callClientMutators.shareRecap, {
          args: { callId, token: createId() },
          ctx: austinCtx,
        });
        const shared = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        yield* runMutator(callClientMutators.unshareRecap, { args: { callId }, ctx: austinCtx });
        const unshared = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(shared.recapShareToken).toBe(token);
        expect(shared.recapSharedById).toBe(FABIA_MEMBER_ID);
        expect(shared.recapSharedAt).not.toBeNull();
        expect(unshared).toMatchObject({
          recapShareToken: null,
          recapSharedAt: null,
          recapSharedById: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a call that hasn't ended and a member outside the circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const endedId = yield* endedInstantCall();
        const liveId = createId();

        yield* createInstantCall(liveId);
        const notEnded = yield* runMutator(callClientMutators.shareRecap, {
          args: { callId: liveId, token: createId() },
          ctx: brunoCtx,
        }).pipe(Effect.exit);

        yield* db.teamMember.deleteMany({
          where: { teamId: ALL_HANDS_TEAM_ID, memberId: FABIA_MEMBER_ID },
        });
        const outsider = yield* runMutator(callClientMutators.shareRecap, {
          args: { callId: endedId, token: createId() },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const outsiderUnshare = yield* runMutator(callClientMutators.unshareRecap, {
          args: { callId: endedId },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(notEnded).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Only an ended call's recap can be shared" }),
          ),
        );
        expect(outsider).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(outsiderUnshare).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses to share a recap that was deleted",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = yield* endedInstantCall();

        yield* db.call.update({
          where: { id: callId },
          data: { recapDeletedAt: new Date(), recapDeletedById: BRUNO_MEMBER_ID },
        });
        const result = yield* runMutator(callClientMutators.shareRecap, {
          args: { callId, token: createId() },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "A deleted recap can't be shared" })),
        );
        expect(
          (yield* db.call.findUniqueOrThrow({ where: { id: callId } })).recapShareToken,
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
