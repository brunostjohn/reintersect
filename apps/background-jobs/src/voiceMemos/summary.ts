import type { VoiceMemoSummary, VoiceMemoSummaryAnswer } from "@reintersect/voice";
import type { ReasoningEffort } from "#ai";
import type { GenerationObservability } from "#ai/generationObservability";
import type { MemoOpenCandidate, MemoResolution } from "./resolved.ts";
import type { MemoSegmentRow, MemoSpeakerRow } from "./speakers.ts";
import { withAiTrace } from "@reintersect/effect/services";
import {
  MEMO_SUMMARY_LIMITS,
  MEMO_SUMMARY_PROMPT_VERSION,
  memoSummaryPrompt,
  VOICE_MEMO_SUMMARY_VERSION,
  VoiceMemoSummaryAnswerSchema,
} from "@reintersect/voice";
import { Array, Config, Duration, Effect, Option, pipe, String } from "effect";
import { generateObject } from "#ai";
import { makeModelRetrySchedule, withModelRetry } from "#ai/modelResilience";
import {
  DEFAULT_VOICE_MEMO_MODEL,
  SUMMARY_MAX_OUTPUT_TOKENS,
  SUMMARY_MIN_DURATION_MS,
  SUMMARY_MIN_WORDS,
} from "./constants.ts";
import { memoResolutions } from "./resolved.ts";
import { memoSpeakerName, memoTranscriptLines } from "./speakers.ts";

const VOICE_MEMO_SUMMARY_FEATURE = "voice_memo_summary";

const WHITESPACE_RUN = /\s+/gu;

export const MEMO_SUMMARY_REASONING: ReasoningEffort = "low";

const withSummaryRetry = withModelRetry(
  makeModelRetrySchedule({
    base: Duration.seconds(2),
    delayCap: Duration.seconds(20),
    totalBudget: Duration.minutes(3),
  }),
);

const voiceMemoModel = Config.string("AI_VOICE_MEMO_MODEL").pipe(
  Config.withDefault(DEFAULT_VOICE_MEMO_MODEL),
);

const clip = (text: string, limit: number) => {
  if (text.length <= limit) return text;

  const cut = text.slice(0, limit - 1);
  const boundary = cut.lastIndexOf(" ");

  return `${(boundary > 0 ? cut.slice(0, boundary) : cut).trimEnd()}…`;
};

const wordCount = (text: string) =>
  Array.filter(text.split(WHITESPACE_RUN), String.isNonEmpty).length;

export interface ShortMemoOptions {
  readonly durationMs: number;
  readonly transcript: string;
}

export const isShortMemo = ({ durationMs, transcript }: ShortMemoOptions) =>
  durationMs < SUMMARY_MIN_DURATION_MS || wordCount(transcript) < SUMMARY_MIN_WORDS;

export interface MemoSummaryRequestOptions {
  readonly model: string;
  readonly request: { readonly system: string; readonly prompt: string };
  readonly observability: Pick<GenerationObservability, "spanName" | "properties">;
}

export const memoSummaryRequest = ({ model, request, observability }: MemoSummaryRequestOptions) =>
  generateObject({
    model,
    prompt: [
      { role: "system", content: request.system },
      { role: "user", content: request.prompt },
    ],
    schema: VoiceMemoSummaryAnswerSchema,
    reasoningEffort: MEMO_SUMMARY_REASONING,
    maxOutputTokens: SUMMARY_MAX_OUTPUT_TOKENS,
    observability: {
      ...observability,
      prompt: { name: "voice-memo-summary", version: MEMO_SUMMARY_PROMPT_VERSION },
    },
  }).pipe(withSummaryRetry);

export const shortMemoSummary = (transcript: string): Option.Option<VoiceMemoSummary> =>
  pipe(
    Option.liftPredicate(transcript.replace(WHITESPACE_RUN, " ").trim(), String.isNonEmpty),
    Option.map((text) => ({
      version: VOICE_MEMO_SUMMARY_VERSION,
      headline: clip(text, MEMO_SUMMARY_LIMITS.headline),
      gist: clip(text, MEMO_SUMMARY_LIMITS.gist),
      topics: [],
      items: [],
    })),
  );

export interface ValidateSummaryOptions {
  readonly summary: VoiceMemoSummary;
  readonly seqs: ReadonlySet<number>;
  readonly speakerIndexes: ReadonlySet<number>;
}

const knownSpeaker = (speakerIndexes: ReadonlySet<number>, index: number | null) =>
  index === null || speakerIndexes.has(index);

export const validateSummary = ({
  summary,
  seqs,
  speakerIndexes,
}: ValidateSummaryOptions): VoiceMemoSummary => ({
  ...summary,
  topics: Array.map(summary.topics, (topic) => ({
    ...topic,
    segmentSeqs: Array.filter(Array.dedupe(topic.segmentSeqs), (seq) => seqs.has(seq)),
  })),
  items: Array.filter(
    summary.items,
    (item) =>
      seqs.has(item.segmentSeq) &&
      knownSpeaker(speakerIndexes, item.speaker) &&
      knownSpeaker(speakerIndexes, item.owner) &&
      knownSpeaker(speakerIndexes, item.addressee),
  ),
});

export interface SummarizeMemoOptions {
  readonly memoId: string;
  readonly organizationId: string;
  readonly teamId: string | null;
  readonly senderUserId: string;
  readonly senderPersonId: string;
  readonly circleName: string | null;
  readonly audience: ReadonlyArray<string>;
  readonly durationMs: number;
  readonly speakers: ReadonlyArray<MemoSpeakerRow>;
  readonly segments: ReadonlyArray<MemoSegmentRow>;
  readonly open: ReadonlyArray<MemoOpenCandidate>;
}

const NO_SUMMARY = {
  summary: Option.none<VoiceMemoSummary>(),
  summaryModel: Option.none<string>(),
  summaryPromptVersion: Option.none<string>(),
  resolutions: Array.empty<MemoResolution>(),
};

export const summarizeMemo = Effect.fn("voiceMemos.summarize")(function* (
  options: SummarizeMemoOptions,
) {
  const model = yield* voiceMemoModel;

  const lines = memoTranscriptLines(options.segments);
  const transcript = Array.join(
    Array.map(lines, ({ text }) => text),
    " ",
  );

  if (isShortMemo({ durationMs: options.durationMs, transcript })) {
    return { ...NO_SUMMARY, summary: shortMemoSummary(transcript) };
  }

  const request = memoSummaryPrompt({
    circleName: options.circleName,
    audience: options.audience,
    speakers: Array.map(options.speakers, (speaker) => {
      const { index, name, external, personId } = memoSpeakerName(speaker);

      return { index, name, external, isSender: personId === options.senderPersonId };
    }),
    lines,
    open: options.open,
  });
  const generated = yield* memoSummaryRequest({
    model,
    request,
    observability: {
      spanName: VOICE_MEMO_SUMMARY_FEATURE,
      properties: { feature: VOICE_MEMO_SUMMARY_FEATURE },
    },
  }).pipe(
    Effect.map(({ value }) => Option.some(value)),
    withAiTrace({
      name: VOICE_MEMO_SUMMARY_FEATURE,
      sessionId: options.memoId,
      distinctId: options.senderUserId,
      groups: {
        organization: options.organizationId,
        ...(options.teamId === null ? {} : { team: options.teamId }),
      },
      properties: { feature: VOICE_MEMO_SUMMARY_FEATURE, voice_memo_id: options.memoId },
    }),
    Effect.catchAll((cause) =>
      Effect.logWarning("Couldn't summarise a voice memo; it stays without a summary", {
        memoId: options.memoId,
        cause,
      }).pipe(Effect.as(Option.none<VoiceMemoSummaryAnswer>())),
    ),
  );

  if (Option.isNone(generated)) return NO_SUMMARY;

  const { resolved, ...summary } = generated.value;
  const seqs = new Set(Array.map(lines, ({ seq }) => seq));

  return {
    summary: Option.some(
      validateSummary({
        summary,
        seqs,
        speakerIndexes: new Set(Array.map(options.speakers, ({ index }) => index)),
      }),
    ),
    summaryModel: Option.some(model),
    summaryPromptVersion: Option.some(MEMO_SUMMARY_PROMPT_VERSION),
    resolutions: memoResolutions({ resolved, candidates: options.open, lines }),
  };
});
