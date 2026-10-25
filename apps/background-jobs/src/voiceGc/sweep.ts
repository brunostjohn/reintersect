import type { CallSpool } from "./select.ts";
import { PrismaService } from "@reintersect/database";
import {
  S3Service,
  STORED_VOICE_CLIP_PREFIX,
  VOICE_CLIP_BUCKET,
  Voiceprints,
} from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect } from "effect";
import { UNLABELED_VOICE_RESOLUTIONS } from "#calls/refine/constants";
import {
  EVAL_SPOOL,
  orphanCandidateClips,
  ROOM_SPOOL,
  spooledCallId,
  staleSpoolKeys,
  VOICE_GC_BATCH,
  VOICE_GC_BUFFER_KEYS_MAX,
  VOICE_GC_CAPS_WINDOW,
  VOICE_GC_UNLABELED_CLIP_AGE,
  VOICE_GC_VOICEPRINT_AGE,
} from "./select.ts";

const SPOOL_BUCKET = "aphrodite";

const ago = (nowMs: number, age: Duration.Duration) => new Date(nowMs - Duration.toMillis(age));

const sum = (counts: ReadonlyArray<number>) =>
  Array.reduce(counts, 0, (total, count) => total + count);

const enforceRecentCaps = Effect.fn("voiceGc.enforceRecentCaps")(function* (nowMs: number) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const touched = yield* db.voiceprint.findMany({
    where: { createdAt: { gte: ago(nowMs, VOICE_GC_CAPS_WINDOW) } },
    distinct: ["personId", "model", "modelVersion"],
    select: { personId: true, model: true, modelVersion: true },
    take: VOICE_GC_BATCH,
  });
  const evicted = yield* Effect.forEach(touched, (version) => voiceprints.enforceCaps(version));

  return sum(evicted);
});

export const deleteUnlabeledClips = Effect.fn("voiceGc.deleteUnlabeledClips")(function* (
  nowMs: number,
) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const stale = yield* db.voiceSpeakerClip.findMany({
    where: {
      createdAt: { lt: ago(nowMs, VOICE_GC_UNLABELED_CLIP_AGE) },
      OR: [
        { callParticipant: { voiceResolution: { in: [...UNLABELED_VOICE_RESOLUTIONS] } } },
        { memoSpeaker: { resolution: { in: [...UNLABELED_VOICE_RESOLUTIONS] } } },
      ],
    },
    orderBy: { createdAt: "asc" },
    select: { id: true },
    take: VOICE_GC_BATCH,
  });

  return yield* voiceprints.deleteSpeakerClips(Array.map(stale, ({ id }) => id));
});

export interface DeleteStaleSpoolsOptions {
  readonly spool: CallSpool;
  readonly nowMs: number;
}

export const deleteStaleSpools = Effect.fn("voiceGc.deleteStaleSpools")(function* ({
  spool,
  nowMs,
}: DeleteStaleSpoolsOptions) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const redis = yield* RedisClientService;

  const listed = yield* Effect.forEach(spool.prefixes, (prefix) =>
    s3.listKeys({ bucket: SPOOL_BUCKET, prefix }),
  );
  const keys = Array.flatten(listed);
  const callIds = Array.dedupe(Array.getSomes(Array.map(keys, (key) => spooledCallId(spool, key))));
  const calls = yield* db.call.findMany({
    where: { id: { in: callIds } },
    select: { id: true, status: true, endedAt: true },
  });
  const stale = Array.take(staleSpoolKeys({ spool, keys, calls, nowMs }), VOICE_GC_BUFFER_KEYS_MAX);
  const staleCallIds = Array.dedupe(
    Array.getSomes(Array.map(stale, (key) => spooledCallId(spool, key))),
  );

  yield* s3
    .deleteFiles({ bucket: SPOOL_BUCKET, keys: stale })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(stale)));
  yield* Effect.forEach(staleCallIds, (callId) => redis.delete(spool.indexKey(callId)), {
    discard: true,
  });

  return stale.length;
});

const deleteOldVoiceprints = Effect.fn("voiceGc.deleteOldVoiceprints")(function* (nowMs: number) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const old = yield* db.voiceprint.findMany({
    where: { createdAt: { lt: ago(nowMs, VOICE_GC_VOICEPRINT_AGE) } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
    take: VOICE_GC_BATCH,
  });

  return yield* voiceprints.deleteByIds(Array.map(old, ({ id }) => id));
});

export const deleteOrphanClips = Effect.fn("voiceGc.deleteOrphanClips")(function* (nowMs: number) {
  const s3 = yield* S3Service;
  const voiceprints = yield* Voiceprints;

  const keys = yield* s3.listKeys({ bucket: VOICE_CLIP_BUCKET, prefix: STORED_VOICE_CLIP_PREFIX });
  const deleted = yield* Effect.forEach(
    Array.chunksOf(orphanCandidateClips({ keys, nowMs }), VOICE_GC_BATCH),
    (clips) => voiceprints.deleteUnreferencedClips(clips),
  );

  return sum(deleted);
});

export const sweepVoiceStorage = Effect.gen(function* () {
  const nowMs = yield* Clock.currentTimeMillis;

  const evicted = yield* enforceRecentCaps(nowMs);
  const clips = yield* deleteUnlabeledClips(nowMs);
  const spools = yield* deleteStaleSpools({ spool: ROOM_SPOOL, nowMs });
  const evalCaptures = yield* deleteStaleSpools({ spool: EVAL_SPOOL, nowMs });
  const voiceprints = yield* deleteOldVoiceprints(nowMs);
  const orphanClips = yield* deleteOrphanClips(nowMs);

  yield* Effect.annotateCurrentSpan({
    "voice.gc.evicted": evicted,
    "voice.gc.clips": clips,
    "voice.gc.spool_objects": spools,
    "voice.gc.eval_objects": evalCaptures,
    "voice.gc.voiceprints": voiceprints,
    "voice.gc.orphan_clips": orphanClips,
  });

  return { evicted, clips, spools, evalCaptures, voiceprints, orphanClips };
});
