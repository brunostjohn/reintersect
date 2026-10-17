import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, FABIA_AUTH, seedCall } from "./callTestFixtures";
import { sendCallRecapToGuests } from "./recapSend";

interface SeedRecapGuestOptions {
  readonly callId: string;
  readonly name: string;
  readonly joined: boolean;
  readonly recapSentAt?: Date;
}

const seedRecapGuest = Effect.fn("test.seedRecapGuest")(function* ({
  callId,
  name,
  joined,
  recapSentAt,
}: SeedRecapGuestOptions) {
  const db = yield* PrismaService;

  const invite = yield* db.callInvite.create({
    data: {
      callId,
      email: `${name.toLowerCase()}-${callId}@example.com`,
      invitedById: BRUNO_MEMBER_ID,
      recapSentAt: recapSentAt ?? null,
    },
  });

  yield* db.callParticipant.create({
    data: {
      callId,
      kind: "guest",
      identity: `guest:${invite.id}`,
      guestName: name,
      inviteId: invite.id,
      firstJoinedAt: joined ? new Date(0) : null,
    },
  });

  return invite.id;
});

const seedEndedCall = Effect.fn("test.seedEndedRecapCall")(function* (
  processingStatus: "ready" | "summarizing",
) {
  const db = yield* PrismaService;

  const callId = createId();

  yield* seedCall({ callId, status: "ended", startedAt: new Date(0) });
  yield* db.call.update({
    where: { id: callId },
    data: {
      processingStatus,
      summary: {
        schemaVersion: 2,
        headline: "Launch moves to Thursday",
        overview: { text: "Launch moves to Thursday", cites: ["s0"] },
        purposes: ["sync"],
        counterpart: null,
        nextSteps: [],
        topics: [],
      },
    },
  });

  return callId;
});

describe("sendCallRecapToGuests", () => {
  it.effect(
    "queues a send for each chosen guest, even one who has it, and records who sent it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const callId = yield* seedEndedCall("ready");
        const alex = yield* seedRecapGuest({
          callId,
          name: "Alex",
          joined: true,
          recapSentAt: new Date(0),
        });
        const sam = yield* seedRecapGuest({ callId, name: "Sam", joined: true });

        const result = yield* sendCallRecapToGuests({
          auth: FABIA_AUTH,
          callId,
          inviteIds: [alex, alex],
        });
        const sends = (yield* jobs.getScheduledJobs).filter(
          ({ jobId }) => jobId === "send-call-recap-email",
        );
        const [sentAtMs] = result.invites.map(({ recapSentAt }) => recapSentAt);
        const invites = yield* db.callInvite.findMany({
          where: { callId },
          select: { id: true, recapSentAt: true, recapSentById: true },
        });

        expect(result.invites).toStrictEqual([
          { id: alex, recapSentAt: sentAtMs, recapSentById: FABIA_MEMBER_ID },
        ]);
        expect(sends).toStrictEqual([
          expect.objectContaining({
            payload: { callInviteId: alex, sentById: FABIA_MEMBER_ID },
            idempotencyKey: `recap-email:${alex}:${sentAtMs}`,
          }),
        ]);
        expect(invites).toEqual(
          expect.arrayContaining([
            { id: alex, recapSentAt: new Date(sentAtMs ?? 0), recapSentById: FABIA_MEMBER_ID },
            { id: sam, recapSentAt: null, recapSentById: null },
          ]),
        );
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_recap_sent_to_guests",
              properties: expect.objectContaining({
                call_id: callId,
                guest_count: 1,
                source: "manual",
              }),
            }),
          ]),
        );
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "refuses a guest who never joined and sends nothing",
    Effect.fn(
      function* () {
        const jobs = yield* BackgroundJobsTest;

        const callId = yield* seedEndedCall("ready");
        const joined = yield* seedRecapGuest({ callId, name: "Alex", joined: true });
        const missed = yield* seedRecapGuest({ callId, name: "Sam", joined: false });

        const error = yield* sendCallRecapToGuests({
          auth: FABIA_AUTH,
          callId,
          inviteIds: [joined, missed],
        }).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "CallRecapGuestNotFoundError", callId });
        expect(
          (yield* jobs.getScheduledJobs).filter(({ jobId }) => jobId === "send-call-recap-email"),
        ).toStrictEqual([]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "refuses while the summary is still being written",
    Effect.fn(
      function* () {
        const callId = yield* seedEndedCall("summarizing");
        const alex = yield* seedRecapGuest({ callId, name: "Alex", joined: true });

        const error = yield* sendCallRecapToGuests({
          auth: FABIA_AUTH,
          callId,
          inviteIds: [alex],
        }).pipe(Effect.flip);

        expect(error).toMatchObject({ _tag: "CallRecapNotReadyError", callId });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );
});
