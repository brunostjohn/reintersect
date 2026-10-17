import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest, NotificationsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PublicLinksDisabledError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { CallNotScheduledError } from "@reintersect/zero/mutations";
import { Clock, Effect, Equal, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { callServerMutators } from "#mutations/server/calls";

const austinCtx = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const fabiaCtx = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const TEN_MINUTES_MS = 10 * 60 * 1000;

interface CreateScheduledCallOptions {
  readonly callId: string;
  readonly scheduledFor: number;
}

const createScheduledCall = ({ callId, scheduledFor }: CreateScheduledCallOptions) =>
  runMutator(callServerMutators.create, {
    args: {
      callId,
      postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      mode: "scheduled",
      scheduledFor,
      invitees: [{ participantId: createId(), memberId: FABIA_MEMBER_ID }],
      inviteEmails: ["guest@example.com"],
    },
    ctx: austinCtx,
  }).pipe(Effect.exit);

describe("[zero.server] calls.create", () => {
  it.live(
    "replaces the placeholder share token, records invites and schedules the reminder and emails",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;
        const posthog = yield* PosthogTest;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        expect(yield* createScheduledCall({ callId, scheduledFor })).toStrictEqual(
          Exit.succeed(undefined),
        );

        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });
        const invites = yield* db.callInvite.findMany({ where: { callId } });

        expect(call.shareToken).not.toBe(callId);
        expect(call.shareToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(invites).toEqual([
          expect.objectContaining({ email: "guest@example.com", invitedById: AUSTIN_MEMBER_ID }),
        ]);

        const scheduled = yield* jobs.getScheduledJobs;
        const reminder = scheduled.find((job) => job.jobId === "send-call-reminder");
        const inviteEmails = scheduled.filter((job) => job.jobId === "send-call-invite-email");

        expect(reminder?.payload).toEqual({ callId, scheduledForMs: scheduledFor });
        expect(reminder?.options).toEqual(
          expect.objectContaining({ deduplication: { id: `reminder:${callId}:${scheduledFor}` } }),
        );
        expect(reminder?.options.delay).toBeGreaterThan(TWO_HOURS_MS - TEN_MINUTES_MS - 60_000);
        expect(reminder?.options.delay).toBeLessThanOrEqual(TWO_HOURS_MS - TEN_MINUTES_MS);
        expect(inviteEmails).toEqual([
          expect.objectContaining({
            payload: { callInviteId: invites[0]?.id, kind: "invite" },
            idempotencyKey: `invite-email:${invites[0]?.id}:invite`,
          }),
        ]);
        expect(yield* notifications.getScheduledNotifications).toEqual([
          expect.objectContaining({
            id: "call-scheduled",
            payload: { callId, invitedMemberIds: [FABIA_MEMBER_ID] },
            actorId: AUSTIN_MEMBER_ID,
            idempotencyKey: callId,
          }),
        ]);
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_scheduled",
              properties: expect.objectContaining({
                call_id: callId,
                invitee_member_count: 1,
                invite_email_count: 1,
                lead_minutes: 120,
                source: "app",
              }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "gives an instant call a real share token without deferring anything",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;

        const callId = createId();

        const result = yield* runMutator(callServerMutators.create, {
          args: {
            callId,
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            teamId: ALL_HANDS_TEAM_ID,
            mode: "instant",
            scheduledFor: null,
            invitees: [],
            inviteEmails: [],
          },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const call = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(call.shareToken).not.toBe(callId);
        expect(yield* jobs.getScheduledJobs).toEqual([]);
        expect(yield* notifications.getScheduledNotifications).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] calls.invite", () => {
  it.live(
    "notifies only the newly invited members and emails only the new guests of a scheduled call",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const notifications = yield* NotificationsTest;
        const posthog = yield* PosthogTest;

        const callId = createId();
        const brunoParticipantId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId, scheduledFor });
        const before = (yield* jobs.getScheduledJobs).length;
        const beforeNotifications = (yield* notifications.getScheduledNotifications).length;
        const beforeEvents = (yield* posthog.getCapturedEvents).length;

        const result = yield* runMutator(callServerMutators.invite, {
          args: {
            callId,
            members: [
              { participantId: createId(), memberId: FABIA_MEMBER_ID },
              { participantId: brunoParticipantId, memberId: BRUNO_MEMBER_ID },
            ],
            emails: [
              { inviteId: createId(), email: "guest@example.com" },
              { inviteId: createId(), email: "new@example.com" },
            ],
          },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const newInvite = yield* db.callInvite.findFirstOrThrow({
          where: { callId, email: "new@example.com" },
        });

        expect(newInvite.invitedById).toBe(FABIA_MEMBER_ID);
        expect((yield* jobs.getScheduledJobs).slice(before)).toEqual([
          expect.objectContaining({
            jobId: "send-call-invite-email",
            payload: { callInviteId: newInvite.id, kind: "invite" },
            idempotencyKey: `invite-email:${newInvite.id}:invite`,
          }),
        ]);
        expect((yield* notifications.getScheduledNotifications).slice(beforeNotifications)).toEqual(
          [
            expect.objectContaining({
              id: "call-scheduled",
              payload: { callId, invitedMemberIds: [BRUNO_MEMBER_ID] },
              actorId: FABIA_MEMBER_ID,
              idempotencyKey: `call-invite:${brunoParticipantId}`,
            }),
          ],
        );
        expect((yield* posthog.getCapturedEvents).slice(beforeEvents)).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "tells members invited into a live call that it is happening now",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const notifications = yield* NotificationsTest;

        const callId = createId();
        const participantId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId, scheduledFor });
        yield* db.call.update({ where: { id: callId }, data: { status: "live" } });

        yield* runMutator(callServerMutators.invite, {
          args: { callId, members: [{ participantId, memberId: BRUNO_MEMBER_ID }], emails: [] },
          ctx: austinCtx,
        });

        expect(yield* notifications.getScheduledNotifications).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: "call-started",
              payload: {
                callId,
                startedByMemberId: AUSTIN_MEMBER_ID,
                invitedMemberIds: [BRUNO_MEMBER_ID],
              },
              actorId: AUSTIN_MEMBER_ID,
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] calls.cancel", () => {
  it.live(
    "emails invitees who were sent an invite and removes the call notifications",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId, scheduledFor });
        yield* db.callInvite.updateMany({ where: { callId }, data: { sentAt: new Date(0) } });

        const invite = yield* db.callInvite.findFirstOrThrow({ where: { callId } });
        const result = yield* callServerMutators.cancel
          .effect({ args: { callId }, ctx: austinCtx })
          .pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "cancelled",
        });

        const scheduled = yield* jobs.getScheduledJobs;

        expect(scheduled).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "send-call-invite-email",
              payload: { callInviteId: invite.id, kind: "cancel" },
              idempotencyKey: `invite-email:${invite.id}:cancel`,
            }),
            expect.objectContaining({
              jobId: "remove-notifications",
              payload: { deleteKey: `call::${callId}` },
            }),
          ]),
        );
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_cancelled",
              properties: expect.objectContaining({ call_id: callId, lead_minutes: 120 }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "refuses to cancel a call that went live after it was read and leaves it live",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId, scheduledFor });
        yield* db.call.update({
          where: { id: callId },
          data: { status: "live", startedAt: new Date(scheduledFor) },
        });

        const result = yield* callServerMutators.cancel
          .effect({ args: { callId }, ctx: austinCtx })
          .pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new CallNotScheduledError({ callId })));
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "live",
        });
        expect(
          (yield* jobs.getScheduledJobs).filter(({ jobId }) => jobId === "remove-notifications"),
        ).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "does not cancel a call whose start was claimed even while its status still reads scheduled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId, scheduledFor });
        yield* db.call.update({
          where: { id: callId },
          data: { startedAt: new Date(scheduledFor) },
        });

        const result = yield* callServerMutators.cancel
          .effect({ args: { callId }, ctx: austinCtx })
          .pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new CallNotScheduledError({ callId })));
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "scheduled",
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] calls invite pages", () => {
  const revalidationsFor = (callId: string) =>
    Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
      Effect.map(getScheduledJobs, (jobs) =>
        jobs.filter(
          ({ jobId, payload }) =>
            jobId === "revalidate-public-recaps" &&
            JSON.stringify(payload) === JSON.stringify({ callIds: [callId] }),
        ),
      ),
    );

  it.live(
    "refreshes the invite pages when a call with sent invite links is renamed or cancelled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const invitedCallId = createId();
        const plainCallId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId: invitedCallId, scheduledFor });
        yield* createScheduledCall({ callId: plainCallId, scheduledFor });
        yield* db.callInvite.updateMany({
          where: { callId: invitedCallId },
          data: { tokenHash: createId(), sentAt: new Date(0) },
        });

        yield* Effect.forEach([invitedCallId, plainCallId], (callId) =>
          runMutator(callServerMutators.rename, {
            args: { callId, title: "Pricing review" },
            ctx: austinCtx,
          }),
        );

        const renamed = yield* revalidationsFor(invitedCallId);

        yield* callServerMutators.cancel.effect({
          args: { callId: invitedCallId },
          ctx: austinCtx,
        });

        expect(renamed).toHaveLength(1);
        expect(yield* revalidationsFor(invitedCallId)).toHaveLength(2);
        expect(yield* revalidationsFor(plainCallId)).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] calls.rename", () => {
  it.live(
    "renames the call and captures call_renamed after commit",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId, scheduledFor });

        const result = yield* runMutator(callServerMutators.rename, {
          args: { callId, title: " Pricing review " },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          title: "Pricing review",
        });
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_renamed",
              properties: expect.objectContaining({ call_id: callId }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] calls.rsvp", () => {
  it.live(
    "records the invited member's answer and captures call_rsvp_recorded",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId, scheduledFor });

        const result = yield* runMutator(callServerMutators.rsvp, {
          args: { callId, response: "declined" },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.callParticipant.findFirstOrThrow({
            where: { callId, memberId: FABIA_MEMBER_ID },
          }),
        ).toMatchObject({ rsvp: "declined", rsvpSource: "app" });
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_rsvp_recorded",
              properties: expect.objectContaining({
                call_id: callId,
                participant_kind: "member",
                response: "declined",
                source: "app",
              }),
            }),
          ]),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "refuses a member who was not invited without capturing anything",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId, scheduledFor });

        const result = yield* runMutator(callServerMutators.rsvp, {
          args: { callId, response: "going" },
          ctx: austinCtx,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(
          (yield* posthog.getCapturedEvents).filter(({ event }) => event === "call_rsvp_recorded"),
        ).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] calls.shareRecap", () => {
  const endedCall = Effect.fn("test.endedCall")(function* () {
    const db = yield* PrismaService;

    const callId = createId();
    const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

    yield* createScheduledCall({ callId, scheduledFor });
    yield* db.call.update({ where: { id: callId }, data: { status: "ended" } });

    return callId;
  });

  it.live(
    "replaces the placeholder with a random token, keeps it on a second share and captures once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const callId = yield* endedCall();
        const placeholder = createId();

        const first = yield* runMutator(callServerMutators.shareRecap, {
          args: { callId, token: placeholder },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);
        const shared = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        yield* runMutator(callServerMutators.shareRecap, {
          args: { callId, token: createId() },
          ctx: austinCtx,
        });
        const again = yield* db.call.findUniqueOrThrow({ where: { id: callId } });

        expect(first).toStrictEqual(Exit.succeed(undefined));
        expect(shared.recapShareToken).not.toBe(placeholder);
        expect(shared.recapShareToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(shared.recapSharedById).toBe(FABIA_MEMBER_ID);
        expect(shared.recapSharedAt).not.toBeNull();
        expect(again.recapShareToken).toBe(shared.recapShareToken);
        expect(
          (yield* posthog.getCapturedEvents).filter(({ event }) => event === "call_recap_shared"),
        ).toEqual([
          expect.objectContaining({ properties: expect.objectContaining({ call_id: callId }) }),
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "refuses to share a deleted recap and records nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const callId = yield* endedCall();

        yield* db.call.update({
          where: { id: callId },
          data: { recapDeletedAt: new Date(), recapDeletedById: AUSTIN_MEMBER_ID },
        });
        const result = yield* runMutator(callServerMutators.shareRecap, {
          args: { callId, token: createId() },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(
          (yield* db.call.findUniqueOrThrow({ where: { id: callId } })).recapShareToken,
        ).toBeNull();
        expect(
          (yield* posthog.getCapturedEvents).filter(({ event }) => event === "call_recap_shared"),
        ).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "refuses a call that hasn't ended without capturing anything",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const callId = createId();
        const scheduledFor = (yield* Clock.currentTimeMillis) + TWO_HOURS_MS;

        yield* createScheduledCall({ callId, scheduledFor });

        const result = yield* runMutator(callServerMutators.shareRecap, {
          args: { callId, token: createId() },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        expect(
          (yield* db.call.findUniqueOrThrow({ where: { id: callId } })).recapShareToken,
        ).toBeNull();
        expect(
          (yield* posthog.getCapturedEvents).filter(({ event }) => event === "call_recap_shared"),
        ).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "refuses to share while the workspace has public links off and records nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const callId = yield* endedCall();

        yield* db.organization.update({
          where: { id: REINTERSECT_ORG_ID },
          data: { publicLinksEnabled: false },
        });
        const result = yield* runMutator(callServerMutators.shareRecap, {
          args: { callId, token: createId() },
          ctx: fabiaCtx,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(new PublicLinksDisabledError()))).toBe(true);
        expect(
          (yield* db.call.findUniqueOrThrow({ where: { id: callId } })).recapShareToken,
        ).toBeNull();
        expect(
          (yield* posthog.getCapturedEvents).filter(({ event }) => event === "call_recap_shared"),
        ).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "stops sharing, clears the link and captures call_recap_unshared only when a link existed",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;
        const jobs = yield* BackgroundJobsTest;

        const callId = yield* endedCall();

        yield* runMutator(callServerMutators.shareRecap, {
          args: { callId, token: createId() },
          ctx: fabiaCtx,
        });
        yield* runMutator(callServerMutators.unshareRecap, { args: { callId }, ctx: austinCtx });
        yield* runMutator(callServerMutators.unshareRecap, { args: { callId }, ctx: austinCtx });

        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          recapShareToken: null,
          recapSharedAt: null,
          recapSharedById: null,
        });
        expect(
          (yield* posthog.getCapturedEvents).filter(({ event }) => event === "call_recap_unshared"),
        ).toEqual([
          expect.objectContaining({ properties: expect.objectContaining({ call_id: callId }) }),
        ]);
        expect(
          (yield* jobs.getScheduledJobs).filter(
            ({ jobId }) => jobId === "revalidate-public-recaps",
          ),
        ).toEqual([expect.objectContaining({ payload: { callIds: [callId] } })]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
