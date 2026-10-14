import type {
  DecodedMemoryExtraction,
  MemoryExtractionSource,
  MemoryExtractionWire,
  MemoryValidationIssue,
} from "@reintersect/agent-memory";
import type { AgentMemoryExtractionTrigger, TokenUsage } from "@reintersect/effect/services";
import type { MemoryBilledTo, MemoryModelCallRecord, MemoryModelRoute } from "#memory/types";
import {
  decodeMemoryExtraction,
  isRepairableIssue,
  projectMemorySource,
} from "@reintersect/agent-memory";
import { withAiSpan } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe, Struct } from "effect";
import { extractMemories, repairMemoryExtraction } from "#memory/model";
import { OPENROUTER_ROUTE } from "#memory/route";

const ISSUE_DESCRIPTION_LIMIT = 20;

const EMPTY_USAGE: TokenUsage = {};

const addUsage = (total: TokenUsage, { usage }: MemoryModelCallRecord): TokenUsage => ({
  inputTokens: (total.inputTokens ?? 0) + (usage.inputTokens ?? 0),
  outputTokens: (total.outputTokens ?? 0) + (usage.outputTokens ?? 0),
  reasoningTokens: (total.reasoningTokens ?? 0) + (usage.reasoningTokens ?? 0),
  cacheReadInputTokens: (total.cacheReadInputTokens ?? 0) + (usage.cacheReadInputTokens ?? 0),
  cacheCreationInputTokens:
    (total.cacheCreationInputTokens ?? 0) + (usage.cacheCreationInputTokens ?? 0),
  cacheReportingExclusive: usage.cacheReportingExclusive,
});

const toCallRecord = Struct.pick(
  "call",
  "route",
  "provider",
  "model",
  "reasoningEffort",
  "usage",
  "costUsd",
  "durationMs",
  "fallbackReason",
);

const firstFallbackReason = (calls: ReadonlyArray<MemoryModelCallRecord>) =>
  pipe(
    calls,
    Array.filterMap((record) => Option.fromNullable(record.fallbackReason)),
    Array.head,
    Option.getOrUndefined,
  );

const billedTo = (calls: ReadonlyArray<MemoryModelCallRecord>): MemoryBilledTo =>
  Array.last(calls).pipe(
    Option.filter((record) => record.route === "subscription"),
    Option.match({
      onNone: () => "reintersect" as const,
      onSome: () => "member_subscription" as const,
    }),
  );

const describeMemoryValidationIssues = (issues: ReadonlyArray<MemoryValidationIssue>) =>
  pipe(
    issues,
    Array.filter(isRepairableIssue),
    Array.map(({ code, message, path }) => `${path.join(".")}: ${message} (${code})`),
    Array.dedupe,
    Array.take(ISSUE_DESCRIPTION_LIMIT),
    Array.join("\n"),
  );

interface SummarizeMemoryCallsOptions {
  readonly calls: ReadonlyArray<MemoryModelCallRecord>;
  readonly decoded: DecodedMemoryExtraction;
  readonly last: MemoryModelCallRecord & {
    readonly promptVersion: string;
    readonly wire: MemoryExtractionWire;
  };
}

const summarizeCalls = ({ calls, decoded, last }: SummarizeMemoryCallsOptions) => ({
  model: last.model,
  promptVersion: last.promptVersion,
  provider: last.provider,
  reasoningEffort: last.reasoningEffort,
  costUsd: last.costUsd,
  wire: last.wire,
  calls,
  usage: Array.reduce(calls, EMPTY_USAGE, addUsage),
  billedTo: billedTo(calls),
  fallbackReason: firstFallbackReason(calls),
  decoded,
  repairAttempted: calls.length > 1,
});

export interface AttemptMemoryExtractionOptions {
  readonly now: Date;
  readonly source: MemoryExtractionSource;
  readonly route?: MemoryModelRoute;
  readonly trigger?: AgentMemoryExtractionTrigger;
}

const MEMORY_ZERO_YIELD_RETRY_MIN_CHARS = 200;

const personCharacters = (modelInput: {
  readonly newMessages: ReadonlyArray<{ readonly role: string; readonly text: string }>;
}) =>
  modelInput.newMessages.reduce(
    (total, message) => (message.role === "person" ? total + message.text.length : total),
    0,
  );

export const attemptMemoryExtraction = Effect.fn("memory.extract.attempt")(
  function* ({ now, route = OPENROUTER_ROUTE, source, trigger }: AttemptMemoryExtractionOptions) {
    const { identities, modelInput, registry } = projectMemorySource(source);

    const decodeWire = (wire: Parameters<typeof decodeMemoryExtraction>[0]["wire"]) =>
      decodeMemoryExtraction({
        wire,
        source,
        registry,
        identities,
        mode: source.mode,
        now,
      });
    const first = yield* extractMemories({ mode: source.mode, modelInput, route, trigger });
    const firstDecoded = decodeWire(first.wire);
    const retry =
      !firstDecoded.repairable &&
      firstDecoded.operations.length === 0 &&
      personCharacters(modelInput) >= MEMORY_ZERO_YIELD_RETRY_MIN_CHARS;

    yield* Effect.annotateCurrentSpan({ "memory.zero_yield.retried": retry });

    const second = retry
      ? yield* extractMemories({ mode: source.mode, modelInput, route, trigger })
      : first;
    const initial = second;
    const decoded = retry ? decodeWire(second.wire) : firstDecoded;
    const earlier = retry ? [toCallRecord(first)] : [];

    if (!decoded.repairable) {
      yield* Effect.annotateCurrentSpan({ "memory.repair.attempted": false });

      return summarizeCalls({ calls: [...earlier, toCallRecord(initial)], decoded, last: initial });
    }

    yield* Effect.annotateCurrentSpan({ "memory.repair.attempted": true });

    const repairRoute: MemoryModelRoute =
      initial.fallbackReason === undefined ? route : OPENROUTER_ROUTE;
    const repaired = yield* repairMemoryExtraction({
      invalidExtraction: initial.wire,
      mode: source.mode,
      modelInput,
      route: repairRoute,
      trigger,
      validationError: describeMemoryValidationIssues(decoded.issues),
    });

    return summarizeCalls({
      calls: [...earlier, toCallRecord(initial), toCallRecord(repaired)],
      decoded: decodeWire(repaired.wire),
      last: repaired,
    });
  },
  (effect, { source }) =>
    effect.pipe(
      withAiSpan({
        name: "memory_extraction",
        input: {
          message_count: source.newMessages.length,
          existing_memory_count: source.existingMemories.length,
          personal_extraction: source.mode.personalExtraction,
        },
        output: (result) => ({
          added: result.decoded.operations.length,
          dropped_invalid: result.decoded.dropped.invalid,
          dropped_secret: result.decoded.dropped.secret,
          repair_attempted: result.repairAttempted,
        }),
      }),
    ),
);
