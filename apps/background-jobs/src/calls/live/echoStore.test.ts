import type { CallEchoWire } from "@reintersect/effect/schema/callLive";
import { describe, expect, it } from "@effect/vitest";
import { callLiveEchoesKey } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer, PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer, Order } from "effect";
import {
  appendEcho,
  claimEchoSlot,
  type EchoCall,
  isThrottled,
  keepShownEcho,
  listEchoes,
} from "./echoStore";

const CALL_ID = "call_store_1";

const echo = (id: string): CallEchoWire => ({
  id,
  kind: "decision",
  text: "Billing moves to the platform circle in October.",
  quote: "Let's move billing over in October.",
  permalink: null,
  observedAt: new Date("2026-09-03T15:02:00.000Z"),
  sourceLabel: "Call · Kickoff · 1:05",
  memberId: null,
  action: null,
  atMs: null,
});

describe("echoStore", () => {
  it.effect("keeps the call's echoes in order and reads them back with their dates", () =>
    Effect.gen(function* () {
      expect(yield* listEchoes(CALL_ID)).toStrictEqual([]);

      yield* appendEcho({ callId: CALL_ID, echo: echo("first") });
      yield* appendEcho({ callId: CALL_ID, echo: echo("second") });

      expect(yield* listEchoes(CALL_ID)).toStrictEqual([echo("first"), echo("second")]);
      expect(yield* listEchoes("call_store_other")).toStrictEqual([]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("keeps one copy of an echo appended twice", () =>
    Effect.gen(function* () {
      yield* appendEcho({ callId: CALL_ID, echo: echo("first") });
      yield* appendEcho({ callId: CALL_ID, echo: echo("first") });

      expect(yield* listEchoes(CALL_ID)).toStrictEqual([echo("first")]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("reads an unreadable list as empty", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* redis.set(callLiveEchoesKey(CALL_ID), "not json");

      expect(yield* listEchoes(CALL_ID)).toStrictEqual([]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("gives the room one echo slot until the throttle lapses", () =>
    Effect.gen(function* () {
      expect(yield* isThrottled(CALL_ID)).toBe(false);
      expect(yield* claimEchoSlot(CALL_ID)).toBe(true);
      expect(yield* isThrottled(CALL_ID)).toBe(true);
      expect(yield* claimEchoSlot(CALL_ID)).toBe(false);
      expect(yield* isThrottled("call_store_other")).toBe(false);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("keeps a shown echo and captures it once for the call's creator", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;
      const call: EchoCall = {
        callId: CALL_ID,
        createdByMemberId: "mem_bruno",
        createdByUserId: "user_bruno",
        organizationId: "org_1",
        teamId: "team_1",
      };

      yield* keepShownEcho({
        call,
        echo: echo("missing"),
        appending: Effect.unsafeMakeSemaphore(1),
      });

      const shown = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "call_echo_shown",
      );

      expect(yield* listEchoes(CALL_ID)).toStrictEqual([echo("missing")]);
      expect(shown).toHaveLength(1);
      expect(shown[0]?.distinctId).toBe("user_bruno");
      expect(shown[0]?.properties).toMatchObject({
        $insert_id: "echo-missing",
        call_id: CALL_ID,
        kind: "decision",
      });
    }).pipe(Effect.provide(Layer.merge(RedisTestLayer, AnalyticsTestLayer))),
  );

  it.effect("keeps the echo when analytics fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* posthog.failCaptures;
      yield* keepShownEcho({
        call: {
          callId: CALL_ID,
          createdByMemberId: "mem_bruno",
          createdByUserId: "user_bruno",
          organizationId: "org_1",
          teamId: "team_1",
        },
        echo: echo("first"),
        appending: Effect.unsafeMakeSemaphore(1),
      });

      expect(yield* listEchoes(CALL_ID)).toStrictEqual([echo("first")]);
    }).pipe(Effect.provide(Layer.merge(RedisTestLayer, AnalyticsTestLayer))),
  );

  it.effect("keeps both echoes when two are shown at once", () =>
    Effect.gen(function* () {
      const appending = yield* Effect.makeSemaphore(1);
      const call: EchoCall = {
        callId: CALL_ID,
        createdByMemberId: "mem_bruno",
        createdByUserId: "user_bruno",
        organizationId: "org_1",
        teamId: "team_1",
      };

      yield* Effect.all(
        [
          keepShownEcho({ call, echo: echo("segment"), appending }),
          keepShownEcho({ call, echo: echo("missing"), appending }),
          keepShownEcho({ call, echo: echo("guest"), appending }),
        ],
        { concurrency: "unbounded" },
      );

      const kept = yield* listEchoes(CALL_ID);

      expect(
        Array.sort(
          Array.map(kept, ({ id }) => id),
          Order.string,
        ),
      ).toStrictEqual(["guest", "missing", "segment"]);
    }).pipe(Effect.provide(Layer.merge(RedisTestLayer, AnalyticsTestLayer))),
  );
});
