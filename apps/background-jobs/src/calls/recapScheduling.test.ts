import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { recapSendPromptTarget, scheduleRecapEmails } from "#calls/recapScheduling";
import { CallSchedulingTest } from "#testFixtures/callScheduling";
import { NotificationsTest } from "#testFixtures/notifications";

interface SeedInviteOptions {
  readonly callId: string;
  readonly key: string;
  readonly participant: { readonly kind: "member" | "guest"; readonly joined: boolean };
  readonly recapSentAt?: Date;
}

const seedInvite = Effect.fn("test.seedRecapInvite")(function* (options: SeedInviteOptions) {
  const db = yield* PrismaService;

  const invite = yield* db.callInvite.create({
    data: {
      id: `${options.callId}-${options.key}`,
      callId: options.callId,
      email: `${options.key}@example.com`,
      invitedById: BRUNO_MEMBER_ID,
      recapSentAt: options.recapSentAt ?? null,
    },
  });

  yield* db.callParticipant.create({
    data: {
      callId: options.callId,
      kind: options.participant.kind,
      identity: `${options.participant.kind}:${invite.id}`,
      guestName: options.key,
      inviteId: invite.id,
      firstJoinedAt: options.participant.joined ? new Date("2026-09-22T10:02:00.000Z") : null,
    },
  });

  return invite.id;
});

const setRecapEmails = (enabled: boolean) =>
  Effect.flatMap(PrismaService, (db) =>
    db.organization.update({
      where: { id: REINTERSECT_ORG_ID },
      data: { callRecapEmailsToGuests: enabled },
    }),
  );

describe("scheduleRecapEmails", () => {
  it.effect("queues one recap per guest who joined and records the send once", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;
      const posthog = yield* PosthogTest;

      const callId = "recap-ready";

      yield* setRecapEmails(true);
      yield* seedCall({ callId, processingStatus: "ready" });

      const joined = yield* seedInvite({
        callId,
        key: "joined",
        participant: { kind: "guest", joined: true },
      });

      yield* seedInvite({ callId, key: "no-show", participant: { kind: "guest", joined: false } });
      yield* seedInvite({ callId, key: "member", participant: { kind: "member", joined: true } });
      yield* seedInvite({
        callId,
        key: "sent",
        participant: { kind: "guest", joined: true },
        recapSentAt: new Date("2026-09-22T11:00:00.000Z"),
      });

      const queued = yield* scheduleRecapEmails(callId);
      const scheduled = yield* scheduling.getScheduled;
      const sent = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "call_recap_sent_to_guests",
      );

      expect(queued).toBe(1);
      expect(scheduled).toEqual([{ kind: "recapEmail", options: { callInviteId: joined } }]);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.properties).toMatchObject({
        call_id: callId,
        guest_count: 1,
        source: "auto",
      });
    }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("queues nothing until the summary is ready", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;

      const callId = "recap-summarizing";

      yield* setRecapEmails(true);
      yield* seedCall({ callId, processingStatus: "summarizing" });
      yield* seedInvite({ callId, key: "joined", participant: { kind: "guest", joined: true } });

      expect(yield* scheduleRecapEmails(callId)).toBe(0);
      expect(yield* scheduling.getScheduled).toEqual([]);
    }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("asks the organiser to send it instead while guest recap emails are off", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallSchedulingTest;
      const notifications = yield* NotificationsTest;
      const posthog = yield* PosthogTest;

      const callId = "recap-emails-off";

      yield* setRecapEmails(false);
      yield* seedCall({ callId, processingStatus: "ready" });
      yield* seedInvite({ callId, key: "joined", participant: { kind: "guest", joined: true } });

      const queued = yield* scheduleRecapEmails(callId);
      const sent = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "call_recap_sent_to_guests",
      );

      expect(queued).toBe(0);
      expect(yield* scheduling.getScheduled).toEqual([]);
      expect(sent).toEqual([]);
      expect(yield* notifications.getScheduledNotifications).toEqual([
        expect.objectContaining({
          id: "call-recap-send",
          payload: { callId },
          idempotencyKey: callId,
        }),
      ]);
    }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("asks nobody when no guest who joined is still waiting for the recap", () =>
    Effect.gen(function* () {
      const notifications = yield* NotificationsTest;

      const callId = "recap-no-guests";

      yield* setRecapEmails(false);
      yield* seedCall({ callId, processingStatus: "ready" });
      yield* seedInvite({ callId, key: "no-show", participant: { kind: "guest", joined: false } });
      yield* seedInvite({
        callId,
        key: "sent",
        participant: { kind: "guest", joined: true },
        recapSentAt: new Date("2026-09-22T11:00:00.000Z"),
      });

      expect(yield* scheduleRecapEmails(callId)).toBe(0);
      expect(yield* notifications.getScheduledNotifications).toEqual([]);
    }).pipe(Effect.provide(CallTestLayer)),
  );
});
describe("recapSendPromptTarget", () => {
  it.effect(
    "names the organiser only while guest recaps are off and a guest who joined waits",
    () =>
      Effect.gen(function* () {
        const callId = "recap-prompt-target";

        yield* setRecapEmails(false);
        yield* seedCall({ callId, processingStatus: "ready" });
        yield* seedInvite({ callId, key: "joined", participant: { kind: "guest", joined: true } });

        expect(yield* recapSendPromptTarget(callId)).toStrictEqual(Option.some(BRUNO_MEMBER_ID));

        yield* setRecapEmails(true);

        expect(yield* recapSendPromptTarget(callId)).toStrictEqual(Option.none());
      }).pipe(Effect.provide(CallTestLayer)),
  );

  it.effect("names nobody when every guest who joined has the recap", () =>
    Effect.gen(function* () {
      const callId = "recap-prompt-none";

      yield* setRecapEmails(false);
      yield* seedCall({ callId, processingStatus: "ready" });
      yield* seedInvite({ callId, key: "no-show", participant: { kind: "guest", joined: false } });
      yield* seedInvite({
        callId,
        key: "sent",
        participant: { kind: "guest", joined: true },
        recapSentAt: new Date("2026-09-22T11:00:00.000Z"),
      });

      expect(yield* recapSendPromptTarget(callId)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(CallTestLayer)),
  );
});
