import type { BatchTranscript, DiarizationResult } from "@reintersect/effect/services";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  AiObservabilityDisabled,
  BatchTranscription,
  BatchTranscriptionError,
  Persons,
  S3Service,
  VOICE_EMBEDDING_DIMS,
  Voiceprints,
  VoiceServiceError,
} from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { scriptedSpeakerDiarization } from "@reintersect/effect/test/voice";
import { createAllDbsLayer } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Duration,
  Effect,
  Exit,
  Layer,
  Option,
  Redacted,
  TestClock,
} from "effect";
import { ambientWindowKey } from "#circleChat/ambient/window";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { createConversation, send, TEAM_ID } from "#circleChat/jobs/testFixtures";
import { DmExtrasSchedulingLive } from "#dmExtras/schedulingLive";
import { replyHintKey } from "#jobDefinitions/answerReplyQuestion";
import { TranscribeVoiceMemo } from "#jobs/transcribeVoiceMemo";
import { readQuietWindow } from "#lib/jobs/quietWindow";
import { StoryScheduling } from "#stories/scheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { wakeAmbientForPlacedMemos } from "./proactive.ts";

const SIGNED_URL = "https://storage.test/memo.webm";

const EMBEDDER = { model: "wespeaker-resnet34-lm", modelVersion: "f0c48c2" };

const unit = (axis: number) =>
  Array.makeBy(VOICE_EMBEDDING_DIMS, (index) => (index === axis ? 1 : 0));

const words = (...entries: ReadonlyArray<readonly [string, number, number]>) =>
  Array.map(entries, ([text, startMs, endMs]) => ({ text, startMs, endMs, confidence: 0.9 }));

const transcript = (spoken: BatchTranscript["words"]): BatchTranscript => ({
  durationMs: 3000,
  language: "en",
  words: spoken,
});

const DISABLED = Exit.fail(new VoiceServiceError({ reason: "Disabled", message: "off" }));

interface LayerOptions {
  readonly transcribe: Effect.Effect<BatchTranscript, BatchTranscriptionError>;
  readonly diarization: Exit.Exit<DiarizationResult, VoiceServiceError>;
}

const testLayer = ({ transcribe, diarization }: LayerOptions) => {
  const s3 = Layer.succeed(S3Service, { getFile: () => Effect.succeed(SIGNED_URL) } as never);
  const base = Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    AiObservabilityDisabled,
    OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
      Layer.provide(FetchHttpClient.layer),
    ),
    StructuringSchedulingLive.pipe(
      Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
    ),
  );

  return Layer.mergeAll(
    Persons.DefaultWithoutDependencies.pipe(
      Layer.provideMerge(Voiceprints.DefaultWithoutDependencies.pipe(Layer.provideMerge(s3))),
    ),
    Layer.succeed(BatchTranscription, { transcribe: () => transcribe }),
    scriptedSpeakerDiarization({ diarizations: [diarization] }),
    DmExtrasSchedulingLive,
    StoryScheduling.DefaultWithoutDependencies,
  ).pipe(Layer.provideMerge(base));
};

const seedPendingMemo = Effect.fn("test.voiceMemos.pendingMemo")(function* (postId?: string) {
  const db = yield* PrismaService;

  const commentId = yield* send({ text: "Voice memo", postId });
  const upload = yield* db.fileUpload.create({
    data: {
      fileName: "memo.webm",
      mimeType: "audio/webm",
      fileSize: 2048,
      memberId: BRUNO_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `voice/memos/${createId()}.webm`,
      status: "Uploaded",
      uploadLocation: "Comment",
      locationId: commentId,
      teamId: TEAM_ID,
      commentId,
    },
    select: { id: true },
  });
  const memo = yield* db.voiceMemo.create({
    data: {
      id: createId(),
      organizationId: REINTERSECT_ORG_ID,
      fileUploadId: upload.id,
      teamId: TEAM_ID,
      commentId,
      senderMemberId: BRUNO_MEMBER_ID,
      durationMs: 3000,
    },
    select: { id: true },
  });

  return { memoId: memo.id, commentId, uploadId: upload.id };
});

const storiesJobsOff = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["STORIES_JOBS", "false"]])).pipe(
    ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
  ),
);

const run = (memoId: string) =>
  TranscribeVoiceMemo.run({ memoId }, Option.none()).pipe(storiesJobsOff);

const scheduledIds = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map(Array.map(({ jobId }) => jobId)),
);

const capturedEvents = (event: string) =>
  Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
    Effect.map(Array.filter((captured) => captured.event === event)),
  );

const memoClaim = (memoId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.voiceMemo.findUniqueOrThrow({ where: { id: memoId }, select: { ambientAt: true } }),
  );

const ambientWindow = Effect.map(
  readQuietWindow(ambientWindowKey(TEAM_ID)),
  Option.map(({ startedAt, lastActivityAt, count }) => ({ startedAt, lastActivityAt, count })),
);

const brunoPersonId = Effect.flatMap(PrismaService, (db) =>
  db.person.findUniqueOrThrow({ where: { memberId: BRUNO_MEMBER_ID }, select: { id: true } }),
).pipe(Effect.map(({ id }) => id));

describe("transcribe-voice-memo", () => {
  it.effect(
    "attributes a memo to the sender when voices can't be told apart and releases placement",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { memoId } = yield* seedPendingMemo();

        yield* run(memoId);

        const memo = yield* db.voiceMemo.findUniqueOrThrow({
          where: { id: memoId },
          include: {
            speakers: { orderBy: { index: "asc" } },
            segments: { orderBy: { seq: "asc" } },
          },
        });
        const personId = yield* brunoPersonId;

        expect(memo).toMatchObject({
          status: "ready",
          transcriptRevision: 1,
          language: "en",
          summary: { version: 1, headline: "On my way", gist: "On my way", topics: [], items: [] },
        });
        expect(memo.speakers).toMatchObject([{ index: 0, personId, resolution: "confirmed" }]);
        expect(memo.segments).toMatchObject([{ seq: 0, text: "On my way", wordCount: 3 }]);
        expect(yield* scheduledIds).toEqual(
          expect.arrayContaining([
            "structure-chat-place",
            "sync-comment-to-meilisearch",
            "structure-voice-memo-topics",
          ]),
        );
        expect(yield* capturedEvents("voice_memo_transcribed")).toMatchObject([
          { properties: expect.objectContaining({ memo_id: memoId, voices: 1, identified: 1 }) },
        ]);
      }).pipe(
        Effect.provide(
          testLayer({
            transcribe: Effect.succeed(
              transcript(words(["On", 0, 300], ["my", 400, 700], ["way", 800, 1100])),
            ),
            diarization: DISABLED,
          }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "enrolls the sender and keeps clips of the voice nobody knows yet",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { memoId, uploadId } = yield* seedPendingMemo();

        yield* run(memoId);

        const personId = yield* brunoPersonId;
        const speakers = yield* db.voiceMemoSpeaker.findMany({
          where: { memoId },
          orderBy: { index: "asc" },
          select: { id: true, index: true, personId: true, resolution: true },
        });
        const prints = yield* db.voiceprint.findMany({
          where: { voiceMemoId: memoId },
          select: { personId: true, channel: true, source: true, clipKey: true },
        });
        const clips = yield* db.voiceSpeakerClip.findMany({
          where: { memoSpeakerId: speakers[1]?.id ?? "" },
          orderBy: { startMs: "asc" },
          select: { clipKey: true },
        });

        expect(speakers).toMatchObject([
          { index: 0, personId, resolution: "confirmed" },
          { index: 1, personId: null, resolution: "unknown" },
        ]);
        expect(prints).toEqual([
          { personId, channel: "memo", source: "memo", clipKey: `memo:${uploadId}#0-1500` },
        ]);
        expect(clips).toEqual([
          { clipKey: `memo:${uploadId}#2000-2400` },
          { clipKey: `memo:${uploadId}#2400-2700` },
        ]);
      }).pipe(
        Effect.provide(
          testLayer({
            transcribe: Effect.succeed(
              transcript(
                words(
                  ["Ship", 0, 300],
                  ["it", 400, 700],
                  ["Friday.", 800, 1100],
                  ["Sure", 2000, 2300],
                  ["thing", 2400, 2700],
                ),
              ),
            ),
            diarization: Exit.succeed({
              model: "nemotron-3-diarization",
              modelVersion: "f667ed7",
              durationMs: 3000,
              frameMs: 80,
              segments: [
                { startMs: 0, endMs: 1800, speaker: 0 },
                { startMs: 2000, endMs: 3000, speaker: 1 },
              ],
              speakers: [
                {
                  index: 0,
                  speechMs: 1800,
                  cleanSpeechMs: 1500,
                  embedding: unit(0),
                  embedder: EMBEDDER,
                  clips: [{ startMs: 0, endMs: 1500 }],
                },
                {
                  index: 1,
                  speechMs: 700,
                  cleanSpeechMs: 700,
                  embedding: unit(1),
                  embedder: EMBEDDER,
                  clips: [
                    { startMs: 2000, endMs: 2400 },
                    { startMs: 2400, endMs: 2700 },
                  ],
                },
              ],
            }),
          }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "claims a filed memo for the ambient window once its transcript is ready, and only once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const postId = yield* createConversation("Pricing page launch");
        const { memoId, commentId } = yield* seedPendingMemo(postId);

        yield* run(memoId);

        const claimed = yield* memoClaim(memoId);
        const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: commentId },
          select: { createdAt: true },
        });

        yield* TestClock.adjust(Duration.seconds(1));
        yield* wakeAmbientForPlacedMemos({ teamId: TEAM_ID, messageIds: [commentId] });

        const scheduled = yield* jobs.getScheduledJobs;

        expect(claimed.ambientAt).not.toBeNull();
        expect(yield* memoClaim(memoId)).toEqual(claimed);
        expect(yield* ambientWindow).toEqual(
          Option.some({
            startedAt: claimed.ambientAt?.getTime(),
            lastActivityAt: claimed.ambientAt?.getTime(),
            count: 1,
          }),
        );
        expect(
          Array.filter(scheduled, ({ jobId }) => jobId === "circle-agent-ambient"),
        ).toHaveLength(1);
        expect(scheduled).toContainEqual(
          expect.objectContaining({
            jobId: "answer-reply-question",
            payload: { replyId: commentId },
            idempotencyKey: replyHintKey(commentId, comment.createdAt.getTime()),
          }),
        );
      }).pipe(
        Effect.provide(
          testLayer({
            transcribe: Effect.succeed(
              transcript(words(["Who", 0, 300], ["has", 400, 700], ["it?", 800, 1100])),
            ),
            diarization: DISABLED,
          }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves an unfiled memo for placement to claim when it files the message, once",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* createConversation("Pricing page launch");
        const { memoId, commentId } = yield* seedPendingMemo();

        yield* run(memoId);

        const unclaimed = yield* memoClaim(memoId);
        const windowAtReady = yield* ambientWindow;

        yield* db.teamMessageBoardPostComment.update({
          where: { id: commentId },
          data: { postId, filing: "machine" },
        });
        yield* TestClock.adjust(Duration.seconds(1));
        yield* wakeAmbientForPlacedMemos({ teamId: TEAM_ID, messageIds: [commentId] });
        yield* TestClock.adjust(Duration.seconds(1));
        yield* wakeAmbientForPlacedMemos({ teamId: TEAM_ID, messageIds: [commentId] });

        expect(unclaimed).toEqual({ ambientAt: null });
        expect(windowAtReady).toEqual(Option.none());
        expect(yield* memoClaim(memoId)).toEqual({ ambientAt: new Date(1000) });
        expect(yield* ambientWindow).toEqual(
          Option.some({ startedAt: 1000, lastActivityAt: 1000, count: 1 }),
        );
      }).pipe(
        Effect.provide(
          testLayer({
            transcribe: Effect.succeed(
              transcript(words(["Who", 0, 300], ["has", 400, 700], ["it?", 800, 1100])),
            ),
            diarization: DISABLED,
          }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "marks the memo failed once and still releases placement when transcription is refused",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { memoId } = yield* seedPendingMemo();

        yield* run(memoId);
        yield* run(memoId);

        const memo = yield* db.voiceMemo.findUniqueOrThrow({ where: { id: memoId } });

        expect(memo).toMatchObject({ status: "failed", failure: "transcription" });
        expect(yield* scheduledIds).toEqual(expect.arrayContaining(["structure-chat-place"]));
        expect(yield* scheduledIds).not.toContain("structure-voice-memo-topics");
        expect(yield* scheduledIds).not.toContain("answer-reply-question");
        expect(yield* capturedEvents("voice_memo_transcription_failed")).toMatchObject([
          { properties: expect.objectContaining({ memo_id: memoId, reason: "transcription" }) },
        ]);
      }).pipe(
        Effect.provide(
          testLayer({
            transcribe: Effect.fail(
              new BatchTranscriptionError({
                provider: "deepgram",
                reason: "Unauthorized",
                retryable: false,
                message: "rejected",
              }),
            ),
            diarization: DISABLED,
          }),
        ),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "lets a retryable transcription failure reach BullMQ",
    () =>
      Effect.gen(function* () {
        const { memoId } = yield* seedPendingMemo();

        const exit = yield* Effect.exit(run(memoId));

        expect(Exit.isFailure(exit)).toBe(true);
      }).pipe(
        Effect.provide(
          testLayer({
            transcribe: Effect.fail(
              new BatchTranscriptionError({
                provider: "deepgram",
                reason: "RateLimited",
                retryable: true,
                message: "slow down",
              }),
            ),
            diarization: DISABLED,
          }),
        ),
      ),
    { timeout: 60_000 },
  );
});
