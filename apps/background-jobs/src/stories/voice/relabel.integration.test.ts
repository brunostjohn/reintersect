import type { VoiceResolution } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Layer } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { seedRegateStory } from "#stories/regate/testFixtures";
import { relabelCitingStories, withCallSpeakerRelabels } from "./notify.ts";
import { callSummary, LABELED_AT, SUMMARY_AT } from "./testFixtures.ts";

const TestLayer = Layer.mergeAll(CallTestLayer, StorySchedulingTestLayer);

interface SeedVoiceCallOptions {
  readonly callId: string;
  readonly credited: (voiceId: string) => string;
  readonly resolution: VoiceResolution;
  readonly labeledAt: Date | null;
}

const seedVoiceCall = Effect.fn("test.relabel.seedVoiceCall")(function* ({
  callId,
  credited,
  resolution,
  labeledAt,
}: SeedVoiceCallOptions) {
  const db = yield* PrismaService;

  yield* seedCall({ callId, transcriptVersion: 1 });

  const voice = yield* db.callParticipant.create({
    data: {
      callId,
      kind: "voice",
      identity: `voice:${callId}-member:0`,
      deviceParticipantId: `${callId}-member`,
      voiceIndex: 0,
      voiceResolution: resolution,
      memberId: FABIA_MEMBER_ID,
      voiceLabeledAt: labeledAt,
    },
    select: { id: true },
  });

  yield* db.call.update({
    where: { id: callId },
    data: {
      summaryTranscriptVersion: 1,
      summaryAt: SUMMARY_AT,
      summary: callSummary({
        handles: { m1: [voice.id] },
        handleCredits: { m1: [credited(voice.id)] },
      }),
    },
  });

  return voice.id;
});

const citeCall = (storyId: string, callId: string) =>
  seedRegateStory({ storyId, sources: [], citations: [["b1", "call", callId]] });

const memberName = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.member
      .findUniqueOrThrow({
        where: { id: memberId },
        select: { user: { select: { name: true, firstName: true, lastName: true } } },
      })
      .pipe(Effect.map(({ user }) => userDisplayName(user))),
  );

const writes = Effect.map(scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload), (jobs) =>
  Array.map(jobs, ({ payload }) => payload),
);

describe("relabelCitingStories", () => {
  it.effect("asks each live story citing a relabeled call to revise who it credited", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedVoiceCall({
        callId: "relabel-call",
        credited: () => BRUNO_MEMBER_ID,
        resolution: "labeled",
        labeledAt: LABELED_AT,
      });
      yield* citeCall("story-relabel-live", "relabel-call");
      yield* citeCall("story-relabel-archived", "relabel-call");
      yield* db.story.update({
        where: { id: "story-relabel-archived" },
        data: { archivedAt: new Date() },
      });

      const bruno = yield* memberName(BRUNO_MEMBER_ID);
      const fabia = yield* memberName(FABIA_MEMBER_ID);
      const requested = yield* relabelCitingStories({ kind: "call", id: "relabel-call" });

      expect(requested).toBe(1);
      expect(yield* writes).toStrictEqual([
        expect.objectContaining({
          storyId: "story-relabel-live",
          reason: "correction",
          urgency: "urgent",
          refreshCause: {
            _tag: "speakersRelabeled",
            sourceRef: { kind: "call", id: "relabel-call" },
            changes: [
              {
                before: { name: bruno, probable: false },
                after: { name: fabia, probable: false },
              },
            ],
          },
        }),
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("tells the writer a guessed voice was confirmed for the same person", () =>
    Effect.gen(function* () {
      yield* seedVoiceCall({
        callId: "confirm-call",
        credited: () => FABIA_MEMBER_ID,
        resolution: "labeled",
        labeledAt: LABELED_AT,
      });
      yield* citeCall("story-confirm", "confirm-call");

      const fabia = yield* memberName(FABIA_MEMBER_ID);

      yield* relabelCitingStories({ kind: "call", id: "confirm-call" });

      expect(Array.map(yield* writes, ({ refreshCause }) => refreshCause)).toStrictEqual([
        {
          _tag: "speakersRelabeled",
          sourceRef: { kind: "call", id: "confirm-call" },
          changes: [
            { before: { name: fabia, probable: true }, after: { name: fabia, probable: false } },
          ],
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("tells the writer which unnamed voice someone named", () =>
    Effect.gen(function* () {
      yield* seedVoiceCall({
        callId: "named-call",
        credited: (voiceId) => voiceId,
        resolution: "labeled",
        labeledAt: LABELED_AT,
      });
      yield* citeCall("story-named", "named-call");

      const fabia = yield* memberName(FABIA_MEMBER_ID);

      yield* relabelCitingStories({ kind: "call", id: "named-call" });

      expect(Array.map(yield* writes, ({ refreshCause }) => refreshCause)).toStrictEqual([
        {
          _tag: "speakersRelabeled",
          sourceRef: { kind: "call", id: "named-call" },
          changes: [
            {
              before: { name: "Voice 1", probable: false },
              after: { name: fabia, probable: false },
            },
          ],
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks nothing when the credits still match the summary", () =>
    Effect.gen(function* () {
      yield* seedVoiceCall({
        callId: "steady-call",
        credited: () => FABIA_MEMBER_ID,
        resolution: "auto",
        labeledAt: null,
      });
      yield* citeCall("story-steady", "steady-call");

      expect(yield* relabelCitingStories({ kind: "call", id: "steady-call" })).toBe(0);
      expect(yield* writes).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("withCallSpeakerRelabels", () => {
  it.effect("diffs the voices around a refine and asks citing stories to drop probably", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const voiceId = yield* seedVoiceCall({
        callId: "refine-call",
        credited: () => FABIA_MEMBER_ID,
        resolution: "auto",
        labeledAt: null,
      });

      yield* citeCall("story-refine", "refine-call");

      const fabia = yield* memberName(FABIA_MEMBER_ID);

      yield* db.callParticipant
        .update({ where: { id: voiceId }, data: { voiceResolution: "confirmed" } })
        .pipe(withCallSpeakerRelabels("refine-call"));

      expect(Array.map(yield* writes, ({ refreshCause }) => refreshCause)).toStrictEqual([
        {
          _tag: "speakersRelabeled",
          sourceRef: { kind: "call", id: "refine-call" },
          changes: [
            { before: { name: fabia, probable: true }, after: { name: fabia, probable: false } },
          ],
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
