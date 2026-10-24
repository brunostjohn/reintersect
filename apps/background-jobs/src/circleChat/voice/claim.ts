import type { MessageVoiceUnitsOptions, VoiceFreeOptions, WithVoiceOptions } from "./types.ts";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Option, Order, pipe } from "effect";
import { voiceSince, voiceTakenBy } from "./ledger.ts";
import { VoiceFree, VoiceHeld, VoiceLockTimeoutError, VoiceUnit, voiceSpoke } from "./types.ts";

export const VOICE_LOCK_PREFIX = "circle-chat:voice:";

export const VOICE_LOCK_WAIT = Duration.seconds(15);

const voiceUnitKey = (unit: VoiceUnit) =>
  VoiceUnit.$match(unit, {
    Conversation: ({ postId }) => `conversation:${postId}`,
    Message: ({ messageId }) => `message:${messageId}`,
  });

const voiceLockIds = (units: ReadonlyArray<VoiceUnit>) =>
  pipe(
    units,
    Array.map((unit) => `${VOICE_LOCK_PREFIX}${voiceUnitKey(unit)}`),
    Array.dedupe,
    Array.sort(Order.string),
  );

export const messageVoiceUnits = ({ messageId, postId }: MessageVoiceUnitsOptions) =>
  Array.prepend(
    Option.toArray(
      Option.map(Option.fromNullable(postId), (filed) => VoiceUnit.Conversation({ postId: filed })),
    ),
    VoiceUnit.Message({ messageId }),
  );

export const annotateVoiceHeld = ({ by, unit }: VoiceHeld) =>
  Effect.annotateCurrentSpan({
    "circle_chat.voice.held_by": by,
    "circle_chat.voice.held_unit": unit._tag,
  });

export const voiceFree = Effect.fn("circleChat.voice.free")(function* ({
  units,
  speaker,
  now,
  own,
}: VoiceFreeOptions) {
  const found = yield* Effect.forEach(
    units,
    (unit) =>
      voiceTakenBy({ unit, since: voiceSince(unit, now), speaker, own }).pipe(
        Effect.map((held) => Option.map(held, (holding) => VoiceHeld({ ...holding, unit }))),
      ),
    { concurrency: "unbounded" },
  );
  const check = pipe(
    Array.getSomes(found),
    Array.head,
    Option.getOrElse(() => VoiceFree()),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_chat.voice.speaker": speaker,
    "circle_chat.voice.units": Array.map(units, ({ _tag }) => _tag).join(","),
    "circle_chat.voice.held_by": check._tag === "VoiceHeld" ? check.by : "none",
  });

  return check;
});

export const withVoice = <A, E, R>({ units, speaker, write, own }: WithVoiceOptions<A, E, R>) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    yield* Effect.forEach(
      voiceLockIds(units),
      (lockId) =>
        redis.synchronizedMutex(lockId).awaitLock.pipe(
          Effect.timeoutFail({
            duration: VOICE_LOCK_WAIT,
            onTimeout: () => new VoiceLockTimeoutError({ lockId }),
          }),
        ),
      { discard: true },
    );

    const now = new Date(yield* Clock.currentTimeMillis);
    const check = yield* voiceFree({ units, speaker, now, own });

    if (check._tag === "VoiceHeld") return check;

    return voiceSpoke(yield* write);
  }).pipe(
    Effect.scoped,
    Effect.withSpan("circleChat.voice.withVoice", {
      attributes: { "circle_chat.voice.speaker": speaker },
    }),
  );
