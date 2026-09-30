import type { LiveKitParticipantTarget, MintLiveKitTokenOptions } from "#services/livekit/index";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer } from "effect";
import { evictStaleListener, mintListenerJoin } from "#calls/listener";
import { LiveKit } from "#services/livekit/index";

const LIVEKIT_URL = "wss://livekit.test";

const TestConfig = ConfigProvider.fromMap(new Map([["LIVEKIT_URL", LIVEKIT_URL]]));

interface LiveKitCalls {
  readonly minted: MintLiveKitTokenOptions[];
  readonly removed: LiveKitParticipantTarget[];
}

const recordingLiveKit = ({ minted, removed }: LiveKitCalls) =>
  Layer.succeed(LiveKit, {
    mintToken: (options: MintLiveKitTokenOptions) =>
      Effect.sync(() => {
        minted.push(options);

        return "listener-token";
      }),
    removeParticipant: (target: LiveKitParticipantTarget) =>
      Effect.sync(() => {
        removed.push(target);
      }),
  } as unknown as LiveKit);

describe("mintListenerJoin", () => {
  it.effect("joins as a data-only agent that never takes a media slot", () =>
    Effect.gen(function* () {
      const calls: LiveKitCalls = { minted: [], removed: [] };

      const join = yield* mintListenerJoin({
        call: { id: "call-1", roomName: "call_call-1" },
      }).pipe(Effect.provide(recordingLiveKit(calls)), Effect.withConfigProvider(TestConfig));

      expect(join).toStrictEqual({
        url: LIVEKIT_URL,
        token: "listener-token",
        identity: "agent:call-1",
      });
      expect(calls.minted).toStrictEqual([
        {
          identity: "agent:call-1",
          name: "Reintersect",
          room: "call_call-1",
          canPublish: false,
          canPublishData: true,
          kind: "agent",
          ttlSeconds: 3600,
          attributes: { role: "listener" },
        },
      ]);
    }),
  );
});

describe("evictStaleListener", () => {
  it.effect("removes the call's agent identity from the room", () =>
    Effect.gen(function* () {
      const calls: LiveKitCalls = { minted: [], removed: [] };

      yield* evictStaleListener({ roomName: "call_call-1", callId: "call-1" }).pipe(
        Effect.provide(recordingLiveKit(calls)),
      );

      expect(calls.removed).toStrictEqual([{ room: "call_call-1", identity: "agent:call-1" }]);
    }),
  );
});
