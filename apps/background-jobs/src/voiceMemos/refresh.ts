import type { VoiceMemoSummary } from "@reintersect/voice";
import type { MemoSummaryCredits } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { VoiceMemoSummarySchema } from "@reintersect/voice";
import { Duration, Effect, Equivalence, Option, Record, Schema } from "effect";
import { SUMMARY_REFRESH_QUIET } from "#calls/summaryRefresh";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { memoryDeduplication } from "#memory/scheduling";
import { memoFollowUps } from "./followUps.ts";
import { loadMemoAudience, loadVoiceMemo } from "./load.ts";
import { REFRESH_VOICE_MEMO_SUMMARY_JOB_OPTIONS } from "./schema.ts";
import { loadPersistedTranscript, memoSummaryCredits } from "./speakers.ts";
import { summarizeMemo } from "./summary.ts";

const StoredCreditsSchema = Schema.Struct({
  credits: Schema.Record({ key: Schema.String, value: Schema.NullOr(Schema.String) }),
});

const decodeStoredCredits = Schema.decodeUnknownOption(StoredCreditsSchema);

const decodeSummary = Schema.decodeUnknownOption(VoiceMemoSummarySchema);

const sameCredits = Record.getEquivalence(Equivalence.strict<string | null>());

export interface MemoCreditsChangedOptions {
  readonly summary: unknown;
  readonly credits: MemoSummaryCredits;
}

export const memoCreditsChanged = ({ summary, credits }: MemoCreditsChangedOptions) =>
  Option.match(decodeStoredCredits(summary), {
    onNone: () => true,
    onSome: (stored) => !sameCredits(stored.credits, credits),
  });

export interface RefreshedTopicsOptions {
  readonly stored: VoiceMemoSummary;
  readonly rewritten: VoiceMemoSummary;
}

export const refreshedTopics = ({ stored, rewritten }: RefreshedTopicsOptions) =>
  rewritten.topics.length === stored.topics.length ? rewritten.topics : stored.topics;

export const scheduleMemoSummaryRefresh = Effect.fn("voiceMemos.scheduleSummaryRefresh")(function* (
  memoId: string,
) {
  const schedule = yield* BackgroundJobs;

  const quietMs = Duration.toMillis(SUMMARY_REFRESH_QUIET);

  yield* schedule("refresh-voice-memo-summary", {
    payload: { memoId },
    ...REFRESH_VOICE_MEMO_SUMMARY_JOB_OPTIONS,
    delay: quietMs,
    deduplication: memoryDeduplication(`memo-refresh:${memoId}`, quietMs),
  });
});

export const memoSummaryNeedsRefresh = Effect.fn("voiceMemos.summaryNeedsRefresh")(function* (
  memoId: string,
) {
  const db = yield* PrismaService;

  const memo = yield* db.voiceMemo.findUnique({
    where: { id: memoId },
    select: { status: true, summary: true, summaryModel: true },
  });

  if (memo === null || memo.status !== "ready" || memo.summaryModel === null) return false;

  const { speakers } = yield* loadPersistedTranscript(memoId);

  return memoCreditsChanged({ summary: memo.summary, credits: memoSummaryCredits(speakers) });
});

export const refreshMemoSummary = Effect.fn("voiceMemos.refreshSummary")(function* (
  memoId: string,
) {
  const db = yield* PrismaService;

  const loaded = yield* loadVoiceMemo(memoId);
  const current = yield* db.voiceMemo.findUnique({
    where: { id: memoId },
    select: { summary: true, summaryModel: true, speakerRevision: true },
  });
  const stored = Option.flatMap(Option.fromNullable(current), ({ summary }) =>
    decodeSummary(summary),
  );

  if (Option.isNone(loaded) || loaded.value.status !== "ready") {
    return yield* Effect.logInfo("Skipped a memo summary refresh: the memo isn't ready", {
      memoId,
    });
  }

  const memo = loaded.value;

  if (current === null || current.summaryModel === null || Option.isNone(stored)) {
    yield* Effect.logInfo("Skipped a memo summary refresh: no model summary to rewrite", {
      memoId,
    });

    return yield* memoFollowUps(memo);
  }

  const { speakers, segments } = yield* loadPersistedTranscript(memoId);
  const credits = memoSummaryCredits(speakers);

  if (!memoCreditsChanged({ summary: current.summary, credits })) {
    yield* Effect.logInfo("Skipped a memo summary refresh: it already names these people", {
      memoId,
    });

    return yield* memoFollowUps(memo);
  }

  const audience = yield* loadMemoAudience(memo);
  const rewritten = yield* summarizeMemo({
    memoId,
    organizationId: memo.organizationId,
    teamId: memo.teamId,
    senderUserId: memo.sender.userId,
    senderPersonId: audience.senderPersonId,
    circleName: memo.team?.name ?? null,
    audience: audience.listeners,
    durationMs: memo.durationMs,
    speakers,
    segments,
    open: [],
  });

  if (Option.isNone(rewritten.summary)) {
    yield* Effect.logWarning("Kept the earlier memo summary: the rewrite failed", { memoId });

    return yield* memoFollowUps(memo);
  }

  const refreshed = {
    ...rewritten.summary.value,
    topics: refreshedTopics({ stored: stored.value, rewritten: rewritten.summary.value }),
    credits,
  };
  const written = yield* db.voiceMemo.updateMany({
    where: { id: memoId, status: "ready", speakerRevision: current.speakerRevision },
    data: {
      summary: refreshed,
      summaryModel: Option.getOrNull(rewritten.summaryModel),
      summaryPromptVersion: Option.getOrNull(rewritten.summaryPromptVersion),
    },
  });

  if (written.count === 0) {
    return yield* Effect.logInfo("Discarded a memo summary refresh a newer label superseded", {
      memoId,
      speakerRevision: current.speakerRevision,
    });
  }

  yield* memoFollowUps(memo);
});
