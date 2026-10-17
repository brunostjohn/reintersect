import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { guestState } from "@reintersect/effect/calls";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import { CallRoutesTestLayer, CallsConfigProvider, seedCall } from "./callTestFixtures";
import { joinCallAsGuest } from "./guestJoin";

const guest = (callId: string) => ({
  id: `${callId}-guest`,
  identity: `guest:${callId}-guest`,
  guestName: "Greta Guest",
});

describe("joinCallAsGuest", () => {
  it.effect(
    "keeps a guest in the lobby while no member is present",
    Effect.fn(
      function* () {
        const callId = createId();

        const call = yield* seedCall({ callId, status: "live", startedAt: new Date(0) });
        const error = yield* joinCallAsGuest({ call, participant: guest(callId) }).pipe(
          Effect.flip,
        );

        expect(guestState({ call, nowMs: 0 })).toBe("lobby");
        expect(error).toMatchObject({ _tag: "CallNotJoinableError", callId, reason: "lobby" });
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );

  it.effect(
    "admits a guest once a member is present and attributes the join to the organizer",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const callId = createId();

        const call = yield* seedCall({
          callId,
          status: "live",
          startedAt: new Date(0),
          presentMemberCount: 1,
        });
        const grant = yield* joinCallAsGuest({ call, participant: guest(callId) });

        expect(guestState({ call, nowMs: 0 })).toBe("joinable");
        expect(grant).toMatchObject({
          token: "livekit-token",
          identity: `guest:${callId}-guest`,
          roomName: `call_${callId}`,
        });
        expect(yield* posthog.getCapturedEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              event: "call_joined",
              properties: expect.objectContaining({ call_id: callId, participant_kind: "guest" }),
            }),
          ]),
        );
      },
      Effect.withConfigProvider(CallsConfigProvider),
      Effect.provide(CallRoutesTestLayer),
    ),
  );
});
