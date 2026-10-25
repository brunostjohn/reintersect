import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { S3Service, Voiceprints } from "@reintersect/effect/services";
import { Array, Effect, Layer } from "effect";
import { CallTestLayer, seedCall, seedListenSession, seedSegments } from "#calls/callTestFixtures";
import { applyVoicePlan } from "./apply.ts";

const CALL_ID = "apply-call";

const DEVICE_ID = `${CALL_ID}-member`;

const makeTestLayer = (deletedKeys: string[]) =>
  Voiceprints.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(
      Layer.merge(
        Layer.succeed(S3Service, {
          deleteFiles: ({ keys }: { readonly keys: ReadonlyArray<string> }) =>
            Effect.sync(() => {
              deletedKeys.push(...keys);
            }),
        } as never),
        CallTestLayer,
      ),
    ),
  );

const seedVoice = Effect.fn("test.seedVoice")(function* (
  voiceIndex: number,
  voiceResolution: "pending" | "labeled",
) {
  const db = yield* PrismaService;

  const voice = yield* db.callParticipant.create({
    data: {
      callId: CALL_ID,
      kind: "voice",
      identity: `voice:${DEVICE_ID}:${voiceIndex}`,
      deviceParticipantId: DEVICE_ID,
      voiceIndex,
      voiceResolution,
    },
    select: { id: true },
  });

  return voice.id;
});

interface SeedLineOptions {
  readonly participantId: string;
  readonly transcriptVersion: number;
  readonly trackSid: string;
  readonly startMs: number;
}

const seedLine = Effect.fn("test.seedLine")(function* ({
  participantId,
  transcriptVersion,
  trackSid,
  startMs,
}: SeedLineOptions) {
  const db = yield* PrismaService;

  const session = yield* seedListenSession({
    callId: CALL_ID,
    startedAt: new Date(Date.parse("2026-09-22T10:00:00.000Z") + startMs),
  });

  yield* seedSegments({
    callId: CALL_ID,
    listenSessionId: session.id,
    transcriptVersion,
    participantId,
    trackSid,
    lines: [{ startMs, endMs: startMs + 2000, text: "We should ship the search rewrite." }],
  });

  return yield* db.callTranscriptSegment.findFirstOrThrow({
    where: { callId: CALL_ID, listenSessionId: session.id },
    select: { id: true, seq: true },
  });
});

const ownerOf = (segmentId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callTranscriptSegment
      .findUniqueOrThrow({ where: { id: segmentId }, select: { participantId: true } })
      .pipe(Effect.map(({ participantId }) => participantId)),
  );

describe("applyVoicePlan", () => {
  it.effect(
    "moves every row of a merged voice, asks put to it included, deletes its clips and never deletes a labeled voice",
    () => {
      const deletedKeys: string[] = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId: CALL_ID, transcriptVersion: 1 });

        const kept = yield* seedVoice(0, "pending");
        const split = yield* seedVoice(1, "pending");
        const labeled = yield* seedVoice(2, "labeled");
        const planned = yield* seedLine({
          participantId: split,
          transcriptVersion: 1,
          trackSid: "TR_room",
          startMs: 1000,
        });
        const otherTrack = yield* seedLine({
          participantId: split,
          transcriptVersion: 1,
          trackSid: "TR_other",
          startMs: 4000,
        });
        const olderVersion = yield* seedLine({
          participantId: split,
          transcriptVersion: 0,
          trackSid: "TR_room",
          startMs: 7000,
        });
        const named = yield* seedLine({
          participantId: labeled,
          transcriptVersion: 1,
          trackSid: "TR_room",
          startMs: 10_000,
        });

        yield* db.callLiveItem.create({
          data: {
            id: `${CALL_ID}_action_${otherTrack.seq}`,
            callId: CALL_ID,
            kind: "action",
            text: "Ship the search rewrite",
            quote: "We should ship the search rewrite.",
            speakerParticipantId: split,
            ownerParticipantId: split,
            transcriptVersion: 1,
            segmentSeq: otherTrack.seq,
            atMs: 4000,
          },
        });
        yield* db.callLiveItem.create({
          data: {
            id: `${CALL_ID}_ask_${planned.seq}`,
            callId: CALL_ID,
            kind: "ask",
            text: "Send the rollout plan",
            quote: "We should ship the search rewrite.",
            speakerParticipantId: labeled,
            addresseeParticipantId: split,
            transcriptVersion: 1,
            segmentSeq: planned.seq,
            atMs: 1000,
          },
        });
        yield* db.voiceSpeakerClip.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            callParticipantId: split,
            clipKey: `voice/clips/${REINTERSECT_ORG_ID}/split.wav`,
            startMs: 1000,
            endMs: 3000,
            speechMs: 2000,
            model: "wespeaker-resnet34-lm",
            modelVersion: "f0c48c2",
          },
        });

        const merged = yield* applyVoicePlan({
          callId: CALL_ID,
          deviceParticipantId: DEVICE_ID,
          newVoices: [],
          plan: {
            voices: new Map([[0, kept]]),
            created: [],
            merges: [
              { from: split, into: kept },
              { from: labeled, into: kept },
            ],
            moves: [
              { segmentId: planned.id, participantId: kept },
              { segmentId: named.id, participantId: kept },
            ],
          },
        });
        const voices = yield* db.callParticipant.findMany({
          where: { callId: CALL_ID, kind: "voice" },
          select: { id: true },
        });
        const item = yield* db.callLiveItem.findFirstOrThrow({
          where: { callId: CALL_ID, kind: "action" },
          select: { speakerParticipantId: true, ownerParticipantId: true },
        });
        const ask = yield* db.callLiveItem.findFirstOrThrow({
          where: { callId: CALL_ID, kind: "ask" },
          select: { speakerParticipantId: true, addresseeParticipantId: true },
        });

        expect(merged).toBe(1);
        expect(Array.map(voices, ({ id }) => id).sort()).toEqual([kept, labeled].sort());
        expect(yield* ownerOf(planned.id)).toBe(kept);
        expect(yield* ownerOf(otherTrack.id)).toBe(kept);
        expect(yield* ownerOf(olderVersion.id)).toBe(kept);
        expect(yield* ownerOf(named.id)).toBe(labeled);
        expect(item).toEqual({ speakerParticipantId: kept, ownerParticipantId: kept });
        expect(ask).toEqual({ speakerParticipantId: labeled, addresseeParticipantId: kept });
        expect(yield* db.voiceSpeakerClip.count({ where: { callParticipantId: split } })).toBe(0);
        expect(deletedKeys).toEqual([`voice/clips/${REINTERSECT_ORG_ID}/split.wav`]);
      }).pipe(Effect.provide(makeTestLayer(deletedKeys)));
    },
    { timeout: 60_000 },
  );
});
