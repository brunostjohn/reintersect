import { PrismaService } from "@reintersect/database";
import { VOICE_SPEAKER_CHANNELS } from "@reintersect/effect/services";
import { Effect, HashMap, Option, SynchronizedRef } from "effect";

const firstFreeGeneration = (maxVoiceIndex: number | null) =>
  Option.match(Option.fromNullable(maxVoiceIndex), {
    onNone: () => 0,
    onSome: (voiceIndex) => Math.floor(voiceIndex / VOICE_SPEAKER_CHANNELS) + 1,
  });

export const makeVoiceGenerations = Effect.fn("calls.live.voiceGenerations")(function* (
  callId: string,
) {
  const db = yield* PrismaService;

  const upcoming = yield* SynchronizedRef.make(HashMap.empty<string, number>());

  const stored = (deviceParticipantId: string) =>
    db.callParticipant
      .aggregate({
        where: { callId, deviceParticipantId, kind: "voice" },
        _max: { voiceIndex: true },
      })
      .pipe(Effect.map(({ _max }) => firstFreeGeneration(_max.voiceIndex)));

  const next = (deviceParticipantId: string) =>
    SynchronizedRef.modifyEffect(upcoming, (known) =>
      Option.match(HashMap.get(known, deviceParticipantId), {
        onSome: Effect.succeed,
        onNone: () => stored(deviceParticipantId),
      }).pipe(
        Effect.map(
          (generation) =>
            [generation, HashMap.set(known, deviceParticipantId, generation + 1)] as const,
        ),
      ),
    ).pipe(Effect.withSpan("calls.live.nextVoiceGeneration"));

  return { next };
});
