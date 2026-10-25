import type { CallLastTimeLine, CallLastTimeLineOptions } from "#calls/lastTimeLine";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsTestLayer,
  PosthogTest,
  ResendTest,
  ResendTestLayer,
} from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import { SendCallReminder } from "#jobs/sendCallReminder";
import { CALL_CREATOR_ID, CALL_ID, CALL_POST_ID, callRecord } from "#testFixtures/calls";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";

const lastTime = vi.hoisted(() => ({
  calls: [] as Array<CallLastTimeLineOptions>,
  line: undefined as CallLastTimeLine | undefined,
}));

vi.mock("@reintersect/effect/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/effect/utils")>()),
  dev: false,
}));

vi.mock("#calls/lastTimeLine", async () => {
  const { Effect: EffectModule, Option: OptionModule } = await import("effect");

  return {
    callLastTimeLine: (options: CallLastTimeLineOptions) =>
      EffectModule.sync(() => {
        lastTime.calls.push(options);

        return OptionModule.fromNullable(lastTime.line);
      }),
  };
});

beforeEach(() => {
  lastTime.calls.length = 0;
  lastTime.line = undefined;
});

const SCHEDULED_FOR = new Date("2026-09-24T22:00:00.000Z");

interface ReminderTestLayerOptions {
  readonly invitee?: unknown;
  readonly readOnly?: boolean;
}

const reminderTestLayer = (
  call: Record<string, unknown>,
  { invitee = null, readOnly = false }: ReminderTestLayerOptions = {},
) =>
  Layer.mergeAll(
    Layer.succeed(PrismaService, {
      call: { findUnique: () => Effect.succeed(call) },
      callParticipant: { findFirst: () => Effect.succeed(invitee) },
      member: { findFirst: () => Effect.succeed(null) },
      teamConnectionPeer: {
        findFirst: () => Effect.succeed(readOnly ? { id: "peer-disconnected" } : null),
      },
    } as never),
    Layer.succeed(AgentMemory, {} as never),
    AnalyticsTestLayer,
    NotificationsTestLayer,
    ResendTestLayer,
  );

const scheduledCall = callRecord({
  status: "scheduled",
  scheduledFor: SCHEDULED_FOR,
  timeZone: "America/Los_Angeles",
  invites: [
    { id: "invite-1", email: "guest@example.com", rsvp: "going" },
    { id: "invite-2", email: "busy@example.com", rsvp: "declined" },
    { id: "invite-3", email: "quiet@example.com", rsvp: null },
  ],
  participants: [{ memberId: "member-declined" }],
  organization: { name: "Acme", logo: null, imageTransformedAt: null },
  createdBy: {
    id: CALL_CREATOR_ID,
    userId: "user-creator",
    deactivated: false,
    timeZone: "America/Los_Angeles",
    user: { name: "Ada Lovelace", firstName: "Ada", lastName: "Lovelace", image: null },
  },
});

const runReminder = SendCallReminder.run(
  { callId: CALL_ID, scheduledForMs: SCHEDULED_FOR.getTime() },
  Option.none(),
);

describe("SendCallReminder", () => {
  it.effect("notifies members and emails invites at the scheduled time, skipping declines", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;
      const resend = yield* ResendTest;

      yield* SendCallReminder.run(
        { callId: CALL_ID, scheduledForMs: SCHEDULED_FOR.getTime() },
        Option.none(),
      );

      expect(yield* notifications.getScheduledNotifications).toStrictEqual([
        expect.objectContaining({
          id: "call-reminder",
          payload: {
            callId: CALL_ID,
            declinedMemberIds: ["member-declined"],
            lastTimeLine: undefined,
          },
          idempotencyKey: `${CALL_ID}-${SCHEDULED_FOR.getTime()}`,
        }),
      ]);
      expect(yield* resend.getSentEmails).toStrictEqual([
        {
          payload: expect.objectContaining({
            to: "guest@example.com",
            subject: "Starting in 10 minutes: your meeting with Acme",
          }),
        },
        { payload: expect.objectContaining({ to: "quiet@example.com" }) },
      ]);
    }).pipe(Effect.provide(reminderTestLayer(scheduledCall))),
  );

  it.effect("adds the last-time line to the notification and keeps it out of guest emails", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;
      const resend = yield* ResendTest;
      const posthog = yield* PosthogTest;

      lastTime.line = { source: "previous_call", text: "Ship the annual plan first" };

      yield* runReminder;

      expect(lastTime.calls).toStrictEqual([
        {
          call: expect.objectContaining({ id: CALL_ID, postId: CALL_POST_ID }),
          subject: { memberId: CALL_CREATOR_ID, orgId: "org-1", userId: "user-creator" },
        },
      ]);
      expect(yield* notifications.getScheduledNotifications).toStrictEqual([
        expect.objectContaining({
          payload: expect.objectContaining({
            lastTimeLine: "Last time: Ship the annual plan first",
          }),
        }),
      ]);

      const sent = yield* resend.getSentEmails;

      expect(sent).toHaveLength(2);
      expect(sent[0]?.payload).toMatchObject({
        html: expect.stringContaining("Your meeting starts in 10"),
        text: expect.stringContaining("UTC"),
      });
      expect(JSON.stringify(sent)).not.toContain("Ship the annual plan first");
      expect(JSON.stringify(sent)).not.toContain("Pricing page");
      expect(JSON.stringify(sent)).not.toContain("Product");
      expect(yield* posthog.getCapturedEvents).toContainEqual(
        expect.objectContaining({
          event: "call_reminder_sent",
          properties: expect.objectContaining({
            call_id: CALL_ID,
            invite_count: 2,
            last_time_source: "previous_call",
            $insert_id: `call-reminder-sent-${CALL_ID}-${SCHEDULED_FOR.getTime()}`,
          }),
        }),
      );
    }).pipe(Effect.provide(reminderTestLayer(scheduledCall))),
  );

  it.effect("records no last-time source when the line is absent", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* runReminder;

      expect(yield* posthog.getCapturedEvents).toContainEqual(
        expect.objectContaining({
          event: "call_reminder_sent",
          properties: expect.objectContaining({ last_time_source: "none" }),
        }),
      );
    }).pipe(Effect.provide(reminderTestLayer(scheduledCall))),
  );

  it.effect("reads the line as the first member invitee when the organiser left", () =>
    Effect.gen(function* () {
      yield* runReminder;

      expect(lastTime.calls).toStrictEqual([
        expect.objectContaining({
          subject: { memberId: "member-2", orgId: "org-1", userId: "user-2" },
        }),
      ]);
    }).pipe(
      Effect.provide(
        reminderTestLayer(
          {
            ...scheduledCall,
            createdBy: { ...scheduledCall.createdBy, deactivated: true },
          },
          { invitee: { member: { id: "member-2", userId: "user-2" } } },
        ),
      ),
    ),
  );

  it.effect("skips the line when nobody active can read it", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* runReminder;

      expect(lastTime.calls).toStrictEqual([]);
      expect(yield* posthog.getCapturedEvents).toContainEqual(
        expect.objectContaining({
          event: "call_reminder_sent",
          properties: expect.objectContaining({ last_time_source: "none" }),
        }),
      );
    }).pipe(
      Effect.provide(
        reminderTestLayer({
          ...scheduledCall,
          createdBy: { ...scheduledCall.createdBy, deactivated: true },
        }),
      ),
    ),
  );

  it.effect("does nothing for a cancelled call", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;
      const resend = yield* ResendTest;

      yield* SendCallReminder.run(
        { callId: CALL_ID, scheduledForMs: SCHEDULED_FOR.getTime() },
        Option.none(),
      );

      expect(yield* notifications.getScheduledNotifications).toStrictEqual([]);
      expect(yield* resend.getSentEmails).toStrictEqual([]);
    }).pipe(Effect.provide(reminderTestLayer({ ...scheduledCall, status: "cancelled" }))),
  );

  it.effect("does nothing when the call was rescheduled", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;
      const resend = yield* ResendTest;

      yield* SendCallReminder.run(
        { callId: CALL_ID, scheduledForMs: SCHEDULED_FOR.getTime() - 3_600_000 },
        Option.none(),
      );

      expect(yield* notifications.getScheduledNotifications).toStrictEqual([]);
      expect(yield* resend.getSentEmails).toStrictEqual([]);
    }).pipe(Effect.provide(reminderTestLayer(scheduledCall))),
  );

  it.effect("does nothing when the call's circle is a read-only connected copy", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;
      const resend = yield* ResendTest;
      const posthog = yield* PosthogTest;

      yield* runReminder;

      expect(yield* notifications.getScheduledNotifications).toStrictEqual([]);
      expect(yield* resend.getSentEmails).toStrictEqual([]);
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provide(reminderTestLayer(scheduledCall, { readOnly: true }))),
  );

  it.effect("reminds each of the two people of a planned call between them, with no emails", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;
      const resend = yield* ResendTest;
      const posthog = yield* PosthogTest;

      yield* runReminder;

      expect(yield* notifications.getScheduledNotifications).toStrictEqual([
        expect.objectContaining({
          id: "call-reminder",
          payload: { callId: CALL_ID, declinedMemberIds: [], recipientMemberId: CALL_CREATOR_ID },
          idempotencyKey: `${CALL_ID}-${SCHEDULED_FOR.getTime()}-${CALL_CREATOR_ID}`,
        }),
        expect.objectContaining({
          id: "call-reminder",
          payload: { callId: CALL_ID, declinedMemberIds: [], recipientMemberId: "member-partner" },
          idempotencyKey: `${CALL_ID}-${SCHEDULED_FOR.getTime()}-member-partner`,
        }),
      ]);
      expect(yield* resend.getSentEmails).toStrictEqual([]);
      expect(lastTime.calls).toStrictEqual([]);
      expect(yield* posthog.getCapturedEvents).toContainEqual(
        expect.objectContaining({
          event: "call_reminder_sent",
          properties: expect.objectContaining({
            call_id: CALL_ID,
            invite_count: 0,
            last_time_source: "none",
          }),
        }),
      );
    }).pipe(
      Effect.provide(
        reminderTestLayer({
          ...scheduledCall,
          teamId: null,
          postId: null,
          post: null,
          team: null,
          invites: [],
          participants: [],
          dmMemberAId: CALL_CREATOR_ID,
          dmMemberBId: "member-partner",
        }),
      ),
    ),
  );

  it.effect("does not remind the person who said they can't make a call between two people", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      yield* runReminder;

      expect(yield* notifications.getScheduledNotifications).toStrictEqual([
        expect.objectContaining({
          payload: { callId: CALL_ID, declinedMemberIds: [], recipientMemberId: CALL_CREATOR_ID },
        }),
      ]);
    }).pipe(
      Effect.provide(
        reminderTestLayer({
          ...scheduledCall,
          teamId: null,
          postId: null,
          post: null,
          team: null,
          invites: [],
          participants: [{ memberId: "member-partner" }],
          dmMemberAId: CALL_CREATOR_ID,
          dmMemberBId: "member-partner",
        }),
      ),
    ),
  );
});
