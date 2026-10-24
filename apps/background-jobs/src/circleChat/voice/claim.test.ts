import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Duration, Effect, Layer, Ref, TestClock } from "effect";
import { messageVoiceUnits, VOICE_LOCK_PREFIX, voiceFree, withVoice } from "./claim.ts";
import { VOICE_QUIET } from "./ledger.ts";
import {
  minutesBefore,
  seedVoiceConversation,
  seedVoiceHint,
  seedVoiceTurn,
  VOICE_MESSAGE_ID,
  VOICE_NOW,
  VOICE_POST_ID,
} from "./testFixtures.ts";
import { VOICE_SPEAKERS, VoiceUnit } from "./types.ts";

const dbLayer = createAllDbsLayer({ seed: true });

const testLayer = Layer.mergeAll(dbLayer, RedisTestLayer);

const CONVERSATION = VoiceUnit.Conversation({ postId: VOICE_POST_ID });
const MESSAGE = VoiceUnit.Message({ messageId: VOICE_MESSAGE_ID });
const UNITS = messageVoiceUnits({ messageId: VOICE_MESSAGE_ID, postId: VOICE_POST_ID });

const recordingRedis = (acquired: Ref.Ref<ReadonlyArray<string>>) =>
  Layer.succeed(RedisClientService, {
    synchronizedMutex: (id: string) => ({
      awaitLock: Ref.update(acquired, Array.append(id)),
    }),
  } as never);

describe("messageVoiceUnits", () => {
  it("claims the message, plus its conversation once it is filed", () => {
    expect(UNITS).toStrictEqual([MESSAGE, CONVERSATION]);
    expect(messageVoiceUnits({ messageId: VOICE_MESSAGE_ID, postId: null })).toStrictEqual([
      MESSAGE,
    ]);
  });
});

describe("voiceFree", () => {
  it.effect(
    "frees the conversation exactly when the quiet window closes",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceTurn({
          id: "voice-turn-boundary",
          postId: VOICE_POST_ID,
          status: "completed",
          outcome: "answer",
          createdAt: minutesBefore(31),
          completedAt: new Date(VOICE_NOW.getTime() - Duration.toMillis(VOICE_QUIET)),
        });

        const atBoundary = yield* voiceFree({
          units: [CONVERSATION],
          speaker: "ambient",
          now: VOICE_NOW,
        });
        const insideWindow = yield* voiceFree({
          units: [CONVERSATION],
          speaker: "ambient",
          now: new Date(VOICE_NOW.getTime() - 1000),
        });

        expect(atBoundary._tag).toBe("VoiceFree");
        expect(insideWindow).toMatchObject({ _tag: "VoiceHeld", by: "agent_turn" });
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a message to one machine annotation ever, long after the conversation is quiet",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceHint({
          replyId: VOICE_MESSAGE_ID,
          status: "answered",
          updatedAt: minutesBefore(60 * 24 * 365),
        });

        const conversation = yield* voiceFree({
          units: [CONVERSATION],
          speaker: "why_note",
          now: VOICE_NOW,
        });
        const message = yield* voiceFree({ units: UNITS, speaker: "why_note", now: VOICE_NOW });

        expect(conversation._tag).toBe("VoiceFree");
        expect(message).toMatchObject({ _tag: "VoiceHeld", by: "hint", unit: MESSAGE });
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds every unprompted speaker but the why-note while a person's agent turn is deciding",
    () =>
      Effect.gen(function* () {
        yield* seedVoiceConversation;
        yield* seedVoiceTurn({
          id: "voice-turn-person",
          postId: VOICE_POST_ID,
          status: "pending",
          trigger: "explicit",
          sourceReplyId: VOICE_MESSAGE_ID,
          createdAt: minutesBefore(1),
        });

        const checks = yield* Effect.forEach(VOICE_SPEAKERS, (speaker) =>
          voiceFree({ units: UNITS, speaker, now: VOICE_NOW }),
        );

        expect(checks).toHaveLength(VOICE_SPEAKERS.length);
        expect(Array.map(checks, (check) => check._tag === "VoiceHeld" && check.by)).toStrictEqual(
          Array.map(VOICE_SPEAKERS, (speaker) => speaker !== "why_note" && "agent_turn"),
        );
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );
});

describe("withVoice", () => {
  it.effect(
    "runs the write and returns its value when the units are free",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(VOICE_NOW.getTime());
        yield* seedVoiceConversation;

        const claim = yield* withVoice({
          units: UNITS,
          speaker: "hint",
          write: seedVoiceHint({ replyId: VOICE_MESSAGE_ID, status: "answered" }),
        });

        expect(claim._tag).toBe("VoiceSpoke");
        expect(yield* db.postReplyHint.count({ where: { replyId: VOICE_MESSAGE_ID } })).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "re-reads the ledger under the locks and skips the write once another speaker took the message",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(VOICE_NOW.getTime());
        yield* seedVoiceConversation;

        const writes = yield* Ref.make(0);
        const first = yield* withVoice({
          units: UNITS,
          speaker: "hint",
          write: seedVoiceHint({ replyId: VOICE_MESSAGE_ID, status: "answered" }),
        });
        const second = yield* withVoice({
          units: [MESSAGE],
          speaker: "why_note",
          write: Ref.update(writes, (count) => count + 1),
        });

        expect(first._tag).toBe("VoiceSpoke");
        expect(second).toMatchObject({ _tag: "VoiceHeld", by: "hint", unit: MESSAGE });
        expect(yield* Ref.get(writes)).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "takes one lock per unit in sorted order",
    () =>
      Effect.gen(function* () {
        const acquired = yield* Ref.make<ReadonlyArray<string>>([]);

        yield* TestClock.setTime(VOICE_NOW.getTime());

        const claim = yield* withVoice({
          units: [
            VoiceUnit.Message({ messageId: "voice-m-b" }),
            VoiceUnit.Conversation({ postId: "voice-p-z" }),
            VoiceUnit.Message({ messageId: "voice-m-a" }),
            VoiceUnit.Message({ messageId: "voice-m-b" }),
          ],
          speaker: "overlap",
          write: Effect.succeed("posted"),
        }).pipe(Effect.provide(recordingRedis(acquired)));

        expect(claim).toMatchObject({ _tag: "VoiceSpoke", value: "posted" });
        expect(yield* Ref.get(acquired)).toStrictEqual([
          `${VOICE_LOCK_PREFIX}conversation:voice-p-z`,
          `${VOICE_LOCK_PREFIX}message:voice-m-a`,
          `${VOICE_LOCK_PREFIX}message:voice-m-b`,
        ]);
      }).pipe(Effect.provide(dbLayer)),
    { timeout: 60_000 },
  );
});
