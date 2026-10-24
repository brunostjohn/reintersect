import type { ReferenceContextReason, ReferenceContextStatus } from "@reintersect/effect/schema";
import { ReferenceContextModelSkipSchema } from "@reintersect/effect/schema";
import { Array, Option, pipe, Schema } from "effect";
import {
  REFERENCE_CONTEXT_MAX_ATTEMPTS,
  REFERENCE_CONTEXT_THREAD_MIN_PROSE,
  REFERENCE_CONTEXTS_PER_POST_MAX,
} from "#referenceContext/config";

const INVARIANT_REASON_PREFIX = "invariant_";

const EXHAUSTIBLE_REASONS: ReadonlyArray<ReferenceContextReason> = ["generation", "timeout"];

const isModelSkip = Schema.is(ReferenceContextModelSkipSchema);

export type GateStop = ReferenceContextReason | "not_synced" | "already_decided";

export interface RecordReadiness {
  readonly goneAt: Date | null;
  readonly syncedAt: Date | null;
}

export const recordReady = ({ goneAt, syncedAt }: RecordReadiness): Option.Option<GateStop> => {
  if (syncedAt === null) return Option.some("not_synced");
  if (goneAt !== null) return Option.some("record_gone");

  return Option.none();
};

export interface PriorDecision {
  readonly attempts: number;
  readonly reason: ReferenceContextReason | null;
  readonly recordRevision: string | null;
  readonly status: ReferenceContextStatus;
}

const settledSkip = (reason: ReferenceContextReason | null) =>
  reason !== null && (reason === "voice_taken" || isModelSkip(reason));

const settledAtRevision = ({ reason, status }: PriorDecision) => {
  if (status === "ready") return true;
  if (status === "skipped") return settledSkip(reason);
  if (status === "failed") return reason?.startsWith(INVARIANT_REASON_PREFIX) ?? false;

  return false;
};

const exhausted = ({ attempts, reason, status }: PriorDecision) =>
  status === "failed" &&
  reason !== null &&
  Array.contains(EXHAUSTIBLE_REASONS, reason) &&
  attempts >= REFERENCE_CONTEXT_MAX_ATTEMPTS;

export const alreadyDecided = (
  prior: PriorDecision,
  currentRevision: string,
): Option.Option<GateStop> =>
  Option.liftPredicate(
    prior,
    (decided) =>
      (decided.recordRevision === currentRevision && settledAtRevision(decided)) ||
      exhausted(decided),
  ).pipe(Option.as<GateStop>("already_decided"));

export const postCap = (generatedCount: number): Option.Option<GateStop> =>
  Option.liftPredicate(generatedCount, (count) => count >= REFERENCE_CONTEXTS_PER_POST_MAX).pipe(
    Option.as<GateStop>("post_cap"),
  );

export const workspaceCap = (generatedLast24h: number, dailyCap: number): Option.Option<GateStop> =>
  Option.liftPredicate(generatedLast24h, (count) => count >= dailyCap).pipe(
    Option.as<GateStop>("workspace_cap"),
  );

export const threadSubstance = (prose: string): Option.Option<GateStop> =>
  Option.liftPredicate(
    prose.trim(),
    (trimmed) => trimmed.length < REFERENCE_CONTEXT_THREAD_MIN_PROSE,
  ).pipe(Option.as<GateStop>("thread_too_thin"));

export interface AvailableContent {
  readonly facts: ReadonlyArray<string>;
  readonly memoryCount: number;
  readonly text: string | null;
}

export const contentAvailable = (content: AvailableContent): Option.Option<GateStop> =>
  Option.liftPredicate(
    content,
    ({ facts, memoryCount, text }) =>
      (text ?? "").trim().length === 0 && facts.length === 0 && memoryCount === 0,
  ).pipe(Option.as<GateStop>("no_content"));

export interface GateInput {
  readonly content: AvailableContent;
  readonly currentRevision: string;
  readonly dailyCap: number;
  readonly generatedCount: number;
  readonly generatedLast24h: number;
  readonly prior: PriorDecision | null;
  readonly prose: string;
  readonly record: RecordReadiness;
}

export const runGates = (input: GateInput) =>
  pipe(
    recordReady(input.record),
    Option.orElse(() =>
      Option.flatMap(Option.fromNullable(input.prior), (prior) =>
        alreadyDecided(prior, input.currentRevision),
      ),
    ),
    Option.orElse(() => postCap(input.generatedCount)),
    Option.orElse(() => workspaceCap(input.generatedLast24h, input.dailyCap)),
    Option.orElse(() => threadSubstance(input.prose)),
    Option.orElse(() => contentAvailable(input.content)),
  );
