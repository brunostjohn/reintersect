import type { LiveKitWebhookEvent } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { FABIA_MEMBER_ID, PrismaConnectionError, PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, seedCall } from "./callTestFixtures";
import { deliverLiveKitEvent } from "./webhookDispatch";

type WebhookEventOptions = Omit<LiveKitWebhookEvent, "id" | "createdAt"> & { readonly id?: string };

const webhookEvent = ({ id = createId(), ...rest }: WebhookEventOptions): LiveKitWebhookEvent => ({
  id,
  createdAt: 0,
  ...rest,
});

const room = (callId: string) => ({ sid: "RM_test", name: `call_${callId}` });

const fabiaParticipant = (sid: string) => ({
  sid,
  identity: `member:${FABIA_MEMBER_ID}`,
  name: "Fabia",
  kind: 0,
});

describe("deliverLiveKitEvent", () => {
  it.effect(
    "applies a redelivered event id only once",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();
        const id = createId();

        yield* seedCall({ callId, status: "live", startedAt: new Date(0), presentMemberCount: 1 });
        yield* deliverLiveKitEvent(
          webhookEvent({
            id,
            event: "participant_joined",
            room: room(callId),
            participant: fabiaParticipant("PA_first"),
          }),
        );
        yield* deliverLiveKitEvent(
          webhookEvent({
            id,
            event: "participant_joined",
            room: room(callId),
            participant: fabiaParticipant("PA_second"),
          }),
        );

        const sessions = yield* db.callParticipantSession.findMany({ where: { callId } });

        expect(sessions.map(({ participantSid }) => participantSid)).toEqual(["PA_first"]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "starts a scheduled call when a member joins its room",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const callId = createId();

        yield* seedCall({ callId, status: "scheduled" });
        yield* deliverLiveKitEvent(
          webhookEvent({
            event: "participant_joined",
            room: room(callId),
            participant: fabiaParticipant("PA_member"),
          }),
        );

        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "live",
          presentMemberCount: 1,
        });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "ends the call when the room finishes and schedules finalization",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const callId = createId();

        yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
        yield* deliverLiveKitEvent(webhookEvent({ event: "room_finished", room: room(callId) }));

        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "ended",
          endReason: "roomFinished",
          processingStatus: "transcribing",
        });
        expect(yield* jobs.getScheduledJobs).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              jobId: "finalize-call",
              payload: { callId, attempt: 0 },
              idempotencyKey: `finalize:${callId}:0:0`,
              options: expect.objectContaining({ delay: 120_000 }),
            }),
            expect.objectContaining({
              jobId: "remove-notifications",
              payload: { deleteKey: `call::${callId}` },
            }),
          ]),
        );
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "accepts events for rooms that belong to no call",
    Effect.fn(
      function* () {
        const jobs = yield* BackgroundJobsTest;

        yield* deliverLiveKitEvent(
          webhookEvent({ event: "room_finished", room: { sid: "RM_other", name: "unrelated" } }),
        );

        expect(yield* jobs.getScheduledJobs).toEqual([]);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "releases the dedupe key and asks LiveKit to redeliver when applying the event fails",
    Effect.fn(
      function* () {
        const redis = yield* RedisClientService;

        const id = createId();
        const unreachableDatabase = {
          call: {
            findUnique: () =>
              Effect.fail(
                new PrismaConnectionError({
                  cause: {} as never,
                  operation: "findUnique",
                  model: "Call",
                }),
              ),
          },
        } as unknown as PrismaService;

        const error = yield* deliverLiveKitEvent(
          webhookEvent({ id, event: "room_finished", room: room(createId()) }),
        ).pipe(Effect.provideService(PrismaService, unreachableDatabase), Effect.flip);

        expect(error).toMatchObject({ _tag: "ServiceUnavailable" });
        expect(yield* redis.has(`livekit:webhook:${id}`)).toBe(false);
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "keeps the dedupe key for an event that cannot apply to the call",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        const liveCallId = createId();
        const callId = createId();
        const id = createId();
        const live = yield* seedCall({
          callId: liveCallId,
          status: "live",
          startedAt: new Date(0),
        });

        yield* db.teamMessageBoardPost.update({
          where: { id: live.postId },
          data: { liveCallId },
        });
        yield* seedCall({ callId, status: "scheduled", postId: live.postId });
        yield* deliverLiveKitEvent(webhookEvent({ id, event: "room_started", room: room(callId) }));

        expect(yield* redis.has(`livekit:webhook:${id}`)).toBe(true);
        expect(yield* db.call.findUniqueOrThrow({ where: { id: callId } })).toMatchObject({
          status: "scheduled",
        });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );
});
