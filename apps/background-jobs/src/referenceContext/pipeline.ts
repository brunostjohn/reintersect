import type {
  ConnectorResourceProviderValue,
  ConnectorResourceRecord,
  ExternalReferenceDetails,
  ReferenceContextReason,
  ReferenceContextStatus,
  ReferenceKind,
  ReferenceProviderSlug,
} from "@reintersect/effect/schema";
import type { ReferenceContextOutput } from "#referenceContext/contextualisePrompt";
import type { ContextDecision, ContextMemory } from "#referenceContext/memoryContext";
import type {
  QuoteSource,
  ReferenceContextBody,
  ReferenceContextProjection,
  ReferenceContextPromptOptions,
  ReferenceContextRecordInput,
} from "#referenceContext/types";
import { Array, Duration, Effect, Either, Match, Option } from "effect";
import { type GateStop, type PriorDecision, runGates } from "#referenceContext/gates";
import { ReferenceContextGeneration } from "#referenceContext/generate";
import { checkContextLine } from "#referenceContext/invariants";
import { recordProjectionOf } from "#referenceContext/projection";
import { groundedQuote } from "#referenceContext/quote";

export const REFERENCE_PROVIDER_SLUGS = {
  Github: "github",
  Linear: "linear",
  Granola: "granola",
  Web: "web",
  Reintersect: "reintersect",
  Integration: "integration",
} as const satisfies Record<ConnectorResourceProviderValue, ReferenceProviderSlug>;

export interface ReferenceContextHost {
  readonly authorMemberId: string;
  readonly authorUserId: string;
  readonly circleName: string;
  readonly commentId: string | null;
  readonly connected: boolean;
  readonly hostKey: string;
  readonly organizationId: string;
  readonly postId: string | null;
  readonly teamId: string;
}

export const referenceContextSetting = ({ postId }: Pick<ReferenceContextHost, "postId">) =>
  postId === null ? ("chat" as const) : ("conversation" as const);

export interface ReferenceContextRecord extends ConnectorResourceRecord {
  readonly goneAt: Date | null;
}

export interface ReferenceContextMemory {
  readonly decisions: ReadonlyArray<ContextDecision>;
  readonly memories: ReadonlyArray<ContextMemory>;
}

export interface ReferenceContextDecisionInput {
  readonly body: Option.Option<ReferenceContextBody>;
  readonly currentRevision: string;
  readonly dailyCap: number;
  readonly details: ExternalReferenceDetails | undefined;
  readonly generatedCount: number;
  readonly generatedLast24h: number;
  readonly host: ReferenceContextHost;
  readonly linked?: ReferenceContextRecordInput["linked"];
  readonly memory: ReferenceContextMemory;
  readonly nodeTitle: string | null;
  readonly prior: PriorDecision | null;
  readonly prose: string;
  readonly record: ReferenceContextRecord;
  readonly today: string;
  readonly transcript: string;
}

export type ReferenceContextDecider = "gate" | "model";

export interface ReferenceContextOutcome {
  readonly costUsd: number | null;
  readonly decidedBy: ReferenceContextDecider;
  readonly kind: ReferenceKind;
  readonly latencyMs: number | null;
  readonly line: string | null;
  readonly memoryKey: string | null;
  readonly model: string | null;
  readonly prompt: ReferenceContextPromptOptions | null;
  readonly quote: string | null;
  readonly quoteSource: QuoteSource | null;
  readonly reason: ReferenceContextReason | null;
  readonly status: ReferenceContextStatus;
  readonly wire: ReferenceContextOutput | null;
}

const UNWRITTEN = {
  costUsd: null,
  latencyMs: null,
  line: null,
  memoryKey: null,
  model: null,
  prompt: null,
  quote: null,
  quoteSource: null,
  wire: null,
} as const;

interface GateOutcomeOptions {
  readonly kind: ReferenceKind;
  readonly prior: PriorDecision | null;
  readonly stop: GateStop;
}

const gateOutcome = ({ kind, prior, stop }: GateOutcomeOptions) =>
  Match.value(stop).pipe(
    Match.when("not_synced", () => ({ status: "pending" as const, reason: null })),
    Match.when("already_decided", () => ({
      status: prior?.status ?? "pending",
      reason: prior?.reason ?? null,
    })),
    Match.orElse((reason) => ({ status: "skipped" as const, reason })),
    (decided) =>
      ({ ...UNWRITTEN, ...decided, decidedBy: "gate", kind }) satisfies ReferenceContextOutcome,
  );

const knownMemoryKey = ({ decisions, memories }: ReferenceContextMemory, key: string | null) =>
  Option.getOrNull(
    Option.filter(Option.fromNullable(key), (candidate) =>
      Array.some([...memories, ...decisions], (memory) => memory.key === candidate),
    ),
  );

interface ModelOutcomeOptions {
  readonly costUsd: number | null;
  readonly input: ReferenceContextDecisionInput;
  readonly latencyMs: number;
  readonly model: string;
  readonly output: ReferenceContextOutput;
  readonly projection: ReferenceContextProjection;
  readonly prompt: ReferenceContextPromptOptions;
}

const modelOutcome = ({
  costUsd,
  input,
  latencyMs,
  model,
  output,
  projection,
  prompt,
}: ModelOutcomeOptions) => {
  const ran = {
    ...UNWRITTEN,
    costUsd,
    decidedBy: "model",
    kind: projection.kind,
    latencyMs,
    model,
    prompt,
    wire: output,
  } as const;

  if (output.decision === "skip") {
    return {
      ...ran,
      status: "skipped",
      reason: output.reason ?? "nothing_to_add",
    } satisfies ReferenceContextOutcome;
  }

  return Either.match(checkContextLine({ line: output.line ?? "", title: projection.title }), {
    onLeft: (reason) => ({ ...ran, status: "failed", reason }) satisfies ReferenceContextOutcome,
    onRight: (line) => {
      const quote = projection.quotable
        ? groundedQuote({
            line,
            quote: output.quote,
            source: projection.text ?? "",
            thread: input.transcript,
          })
        : null;

      return {
        ...ran,
        status: "ready",
        reason: null,
        line,
        memoryKey: knownMemoryKey(input.memory, output.memoryKey),
        quote: quote?.text ?? null,
        quoteSource: quote?.source ?? null,
      } satisfies ReferenceContextOutcome;
    },
  });
};

export const decideReferenceContext = Effect.fn("referenceContext.decide")(function* (
  input: ReferenceContextDecisionInput,
) {
  const generation = yield* ReferenceContextGeneration;

  const { host, memory, record } = input;
  const projection = recordProjectionOf({
    body: input.body,
    details: input.details,
    host: { connected: host.connected, teamId: host.teamId },
    linked: input.linked,
    nodeTitle: input.nodeTitle,
    record,
  });
  const stop = runGates({
    content: {
      facts: projection.facts,
      memoryCount: memory.memories.length + memory.decisions.length,
      text: projection.text,
    },
    currentRevision: input.currentRevision,
    dailyCap: input.dailyCap,
    generatedCount: input.generatedCount,
    generatedLast24h: input.generatedLast24h,
    prior: input.prior,
    prose: input.prose,
    record: { goneAt: record.goneAt, syncedAt: record.syncedAt },
  });

  if (Option.isSome(stop)) {
    return gateOutcome({ kind: projection.kind, prior: input.prior, stop: stop.value });
  }

  const prompt: ReferenceContextPromptOptions = {
    circleName: host.circleName,
    decisions: memory.decisions,
    facts: projection.facts,
    kindLabel: projection.kindLabel,
    memories: memory.memories,
    setting: referenceContextSetting(host),
    sourceLabel: projection.sourceLabel,
    text: projection.text,
    title: projection.title,
    today: input.today,
    transcript: input.transcript,
  };
  const [elapsed, generated] = yield* Effect.timed(
    Effect.either(
      generation.generate({
        prompt,
        trace: {
          authorUserId: host.authorUserId,
          kind: projection.kind,
          organizationId: host.organizationId,
          postId: host.postId,
          provider: REFERENCE_PROVIDER_SLUGS[record.provider],
          teamId: host.teamId,
        },
      }),
    ),
  );
  const latencyMs = Duration.toMillis(elapsed);

  return Either.match(generated, {
    onLeft: () =>
      ({
        ...UNWRITTEN,
        decidedBy: "model",
        kind: projection.kind,
        latencyMs,
        prompt,
        reason: "generation",
        status: "failed",
      }) satisfies ReferenceContextOutcome,
    onRight: ({ costUsd, model, output }) =>
      modelOutcome({ costUsd, input, latencyMs, model, output, projection, prompt }),
  });
});
