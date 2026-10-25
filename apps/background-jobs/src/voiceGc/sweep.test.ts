import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { callLiveEvalKey } from "@reintersect/effect/calls";
import { S3Service, Voiceprints } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Layer } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { EVAL_SPOOL } from "./select.ts";
import { deleteOrphanClips, deleteStaleSpools, deleteUnlabeledClips } from "./sweep.ts";

const CREATED_AT = new Date("2026-01-01T00:00:00.000Z");

const NOW_MS = Date.parse("2026-03-01T00:00:00.000Z");

const HOUR_MS = 3_600_000;

interface TestStorage {
  readonly listed: Readonly<Record<string, ReadonlyArray<string>>>;
  readonly deletedKeys: string[];
}

const makeTestLayer = ({ listed, deletedKeys }: TestStorage) =>
  Voiceprints.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(
      Layer.merge(
        Layer.succeed(S3Service, {
          listKeys: ({ prefix }: { readonly prefix: string }) =>
            Effect.succeed(listed[prefix] ?? []),
          deleteFiles: ({ keys }: { readonly keys: ReadonlyArray<string> }) =>
            Effect.sync(() => {
              deletedKeys.push(...keys);
            }),
        } as never),
        CallTestLayer,
      ),
    ),
  );

interface SeedVoiceWithClipOptions {
  readonly callId: string;
  readonly voiceIndex: number;
  readonly voiceResolution: "unknown" | "labeled";
  readonly clipKey?: string;
}

const seedVoiceWithClip = Effect.fn("test.seedVoiceWithClip")(function* ({
  callId,
  voiceIndex,
  voiceResolution,
  clipKey,
}: SeedVoiceWithClipOptions) {
  const db = yield* PrismaService;

  const voice = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "voice",
      identity: `voice:${callId}-member:${voiceIndex}`,
      deviceParticipantId: `${callId}-member`,
      voiceIndex,
      voiceResolution,
    },
    select: { id: true },
  });

  yield* db.voiceSpeakerClip.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      callParticipantId: voice.id,
      clipKey: clipKey ?? `voice/clips/${REINTERSECT_ORG_ID}/${voice.id}.wav`,
      startMs: 0,
      endMs: 5000,
      speechMs: 5000,
      model: "wespeaker-resnet34-lm",
      modelVersion: "f0c48c2",
      createdAt: CREATED_AT,
    },
  });

  return voice.id;
});

describe("deleteUnlabeledClips", () => {
  it.effect("drops month-old clips of voices nobody named and keeps named ones", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedCall({ callId: "gc-call" });

      const unnamed = yield* seedVoiceWithClip({
        callId: "gc-call",
        voiceIndex: 0,
        voiceResolution: "unknown",
      });
      const named = yield* seedVoiceWithClip({
        callId: "gc-call",
        voiceIndex: 1,
        voiceResolution: "labeled",
      });

      expect(yield* deleteUnlabeledClips(NOW_MS)).toBe(1);
      expect(yield* db.voiceSpeakerClip.count({ where: { callParticipantId: unnamed } })).toBe(0);
      expect(yield* db.voiceSpeakerClip.count({ where: { callParticipantId: named } })).toBe(1);
    }).pipe(Effect.provide(makeTestLayer({ listed: {}, deletedKeys: [] }))),
  );
});

describe("deleteOrphanClips", () => {
  it.effect("deletes clip objects no row references once they are an hour old", () => {
    const referenced = `voice/clips/${REINTERSECT_ORG_ID}/${createUlid(NOW_MS - 2 * HOUR_MS)}.wav`;
    const orphan = `voice/clips/${REINTERSECT_ORG_ID}/${createUlid(NOW_MS - 3 * HOUR_MS)}.wav`;
    const uploading = `voice/clips/${REINTERSECT_ORG_ID}/${createUlid(NOW_MS - 60_000)}.wav`;
    const deletedKeys: string[] = [];
    const listed = {
      "voice/clips/": [
        referenced,
        orphan,
        uploading,
        `voice/clips/${REINTERSECT_ORG_ID}/legacy.wav`,
      ],
    };

    return Effect.gen(function* () {
      yield* seedCall({ callId: "gc-orphan" });
      yield* seedVoiceWithClip({
        callId: "gc-orphan",
        voiceIndex: 0,
        voiceResolution: "unknown",
        clipKey: referenced,
      });

      expect(yield* deleteOrphanClips(NOW_MS)).toBe(1);
      expect(deletedKeys).toEqual([orphan]);
    }).pipe(Effect.provide(makeTestLayer({ listed, deletedKeys })));
  });
});

describe("deleteStaleSpools", () => {
  it.effect("deletes eval captures and their index 14 days after the call ended", () => {
    const old = "voice/eval/gc-eval-old/member%3Ax/0-0-60000.pcm";
    const recent = "voice/eval/gc-eval-recent/member%3Ax/0-0-60000.pcm";
    const deletedKeys: string[] = [];
    const nowMs = Date.parse("2026-10-07T10:10:00.000Z");

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const redis = yield* RedisClientService;

      yield* seedCall({ callId: "gc-eval-old" });
      yield* seedCall({ callId: "gc-eval-recent" });
      yield* db.call.update({
        where: { id: "gc-eval-recent" },
        data: { endedAt: new Date(nowMs - 3 * 24 * HOUR_MS) },
      });
      yield* Effect.forEach(
        ["gc-eval-old", "gc-eval-recent"],
        (callId) =>
          redis.stream.xadd({ key: callLiveEvalKey(callId), fields: { objectKey: callId } }),
        { discard: true },
      );

      expect(yield* deleteStaleSpools({ spool: EVAL_SPOOL, nowMs })).toBe(1);
      expect(deletedKeys).toEqual([old]);
      expect(yield* redis.stream.xlen(callLiveEvalKey("gc-eval-old"))).toBe(0);
      expect(yield* redis.stream.xlen(callLiveEvalKey("gc-eval-recent"))).toBe(1);
    }).pipe(
      Effect.provide(makeTestLayer({ listed: { "voice/eval/": [old, recent] }, deletedKeys })),
    );
  });
});
