import type { Recheck } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect } from "effect";
import { vi } from "vitest";
import { structuringLockId } from "#circleChat/place/circle";
import { abandonRecheckJob, recheckRequestKey, runRecheckJob } from "./recheck.ts";
import {
  CASCADE_ONLY,
  StructuringTestLayer,
  scheduledJobs,
  send,
  TEAM_ID,
  withConfig,
  withFlagOn,
} from "./testFixtures.ts";
import { RECHECK_JOB } from "./windows.ts";

vi.mock("#notifications/circleChat/burst", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    scheduleChatBurstNotifications: () => EffectRuntime.void,
  };
});

const PLACE_REQUEST_KEY = `structure-chat-place-${TEAM_ID}-1000`;

const recheckPayload = (messageIds: ReadonlyArray<string>): Recheck => ({
  teamId: TEAM_ID,
  placeRequestKey: PLACE_REQUEST_KEY,
  messageIds,
  wait: 0,
});

const cascadeOnly = withConfig(CASCADE_ONLY);

describe("structure-chat-recheck", () => {
  it.effect(
    "rechecks the place pass's unsettled messages under its own request key",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const message = yield* send({ text: "thanks!" });
        const payload = recheckPayload([message]);

        yield* runRecheckJob(payload);

        expect(recheckRequestKey(payload)).toBe(`structure-chat-recheck-${PLACE_REQUEST_KEY}`);
        expect(
          yield* db.messagePlacementLog.findMany({
            where: { messageId: message, role: "primary" },
            select: { requestKey: true, pass: true },
          }),
        ).toEqual([{ requestKey: recheckRequestKey(payload), pass: "recheck" }]);
        expect(yield* scheduledJobs(RECHECK_JOB)).toEqual([]);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "waits for a busy circle and then gives the pass's targets a failed row on final failure",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const redis = yield* RedisClientService;

        const message = yield* send({ text: "thanks!" });
        const payload = recheckPayload([message]);

        yield* redis.synchronizedMutex(structuringLockId(TEAM_ID)).unsafeLock;
        yield* runRecheckJob(payload);

        expect(
          Array.map(yield* scheduledJobs(RECHECK_JOB), ({ idempotencyKey, payload: queued }) => ({
            idempotencyKey,
            queued,
          })),
        ).toEqual([
          { idempotencyKey: `${PLACE_REQUEST_KEY}-wait-1`, queued: { ...payload, wait: 1 } },
        ]);

        yield* abandonRecheckJob(payload);

        expect(
          yield* db.messagePlacementLog.findMany({
            where: { messageId: message },
            select: { requestKey: true, pass: true, outcome: true },
          }),
        ).toEqual([{ requestKey: recheckRequestKey(payload), pass: "recheck", outcome: "failed" }]);
      }).pipe(withFlagOn, cascadeOnly, Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );
});
