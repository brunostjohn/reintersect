import type { People } from "@reintersect/chat-structuring/contract";
import type { Placement } from "@reintersect/chat-structuring/rules";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { AliasMapping } from "#circleChat/prompts/aliases";
import type { StructuringPrompt } from "#circleChat/prompts/cache";
import type {
  AssignAnswer,
  AssignModel,
  BackfillAnswer,
  BackfillBatch,
  BackfillBatchRecord,
  BackfillCallRecord,
  CallUsage,
} from "#evals/structuring/backfill/types";
import { Array, Duration, Effect, Either, Option, Ref } from "effect";
import { PROVISIONAL_BELOW } from "#circleChat/constants";
import { applyInlineReplyPrior } from "#circleChat/place/hysteresis";
import { fromAssignAliases } from "#circleChat/prompts/aliases";
import { assignRepairSuffix, buildAssignPrompt } from "#circleChat/prompts/assign";
import { appendToPrompt, structuringCacheKey } from "#circleChat/prompts/cache";

export const NO_USAGE: CallUsage = {
  inputTokens: Option.none(),
  cachedInputTokens: Option.none(),
  outputTokens: Option.none(),
  reasoningTokens: Option.none(),
};

export const EMPTY_OUTPUT: AssignAnswer["value"] = { assignments: [], newConversations: [] };

const placementsOf = (mapping: AliasMapping, request: PlacementRequest) =>
  applyInlineReplyPrior({
    request,
    placements: Array.map(
      mapping.output.assignments,
      ({ messageId, conversation, confidence }): Placement => ({
        messageId,
        conversation,
        confidence,
        provisional: confidence < PROVISIONAL_BELOW,
        pinned: false,
        overridable: false,
        source: "frontier",
        batch: Option.some({
          batchId: request.batchId,
          position: Array.findFirstIndex(request.targets, ({ id }) => id === messageId),
          inBatchRef: Option.none(),
        }),
      }),
    ),
  });

export const unplacedAnswer = (request: PlacementRequest): BackfillAnswer => {
  const ids = Array.map(request.targets, ({ id }) => id);

  return { result: { placements: [], escalated: ids }, failedIds: ids, newConversations: [] };
};

interface AttemptOptions<R> {
  readonly model: AssignModel<R>;
  readonly batch: BackfillBatch;
  readonly prompt: StructuringPrompt;
  readonly kind: BackfillCallRecord["kind"];
}

interface Attempt {
  readonly answer: Option.Option<AssignAnswer>;
  readonly record: BackfillCallRecord;
}

const attempt = <R>({ model, batch, prompt, kind }: AttemptOptions<R>) =>
  Effect.map(
    Effect.timed(Effect.either(model.generate({ prompt, pass: batch.pass }))),
    ([elapsed, outcome]) => {
      const latencyMs = Duration.toMillis(elapsed);

      return Either.match(outcome, {
        onLeft: (error): Attempt => ({
          answer: Option.none(),
          record: {
            kind,
            outcome: "failed",
            aliasErrors: 0,
            usage: NO_USAGE,
            costUsd: Option.none(),
            latencyMs,
            failure: Option.some(error.reason),
          },
        }),
        onRight: (answer): Attempt => ({
          answer: Option.some(answer),
          record: {
            kind,
            outcome: answer.outcome,
            aliasErrors: 0,
            usage: answer.usage,
            costUsd: answer.costUsd,
            latencyMs,
            failure: Option.none(),
          },
        }),
      });
    },
  );

interface Repaired {
  readonly mapping: AliasMapping;
  readonly calls: ReadonlyArray<BackfillCallRecord>;
}

export interface BackfillAssignOptions<R> {
  readonly model: AssignModel<R>;
  readonly batch: BackfillBatch;
  readonly people: People;
  readonly ledger: Ref.Ref<ReadonlyArray<BackfillBatchRecord>>;
}

export const runBackfillAssign = <R>({ model, batch, people, ledger }: BackfillAssignOptions<R>) =>
  Effect.gen(function* () {
    const { request } = batch;
    const { parts, aliases } = buildAssignPrompt({
      request,
      people,
      statuses: Option.none(),
      promiseActs: false,
    });
    const prompt = {
      ...parts,
      cacheKey: structuringCacheKey({
        task: "assign",
        variant: model.reasoning[batch.pass],
        scopeId: request.circleId,
      }),
    };
    const record = (calls: ReadonlyArray<BackfillCallRecord>, unplaced: number) =>
      Ref.update(
        ledger,
        Array.append<BackfillBatchRecord>({
          scriptId: request.scriptId,
          circleId: request.circleId,
          pass: batch.pass,
          targets: request.targets.length,
          contextLines: request.stream.length - request.targets.length,
          cards: request.cards.length,
          unplaced,
          calls,
        }),
      );

    const initial = yield* attempt({ model, batch, prompt, kind: "initial" });

    if (Option.isNone(initial.answer)) {
      yield* record([initial.record], request.targets.length);

      return unplacedAnswer(request);
    }

    const first = initial.answer.value;
    const firstMapping = fromAssignAliases(first.value, aliases);
    const initialRecord: BackfillCallRecord = {
      ...initial.record,
      aliasErrors: firstMapping.errors.length,
    };
    const repaired = yield* Effect.if(Array.isNonEmptyReadonlyArray(firstMapping.errors), {
      onTrue: () =>
        Effect.map(
          attempt({
            model,
            batch,
            prompt: appendToPrompt(
              prompt,
              assignRepairSuffix({ output: first.value, errors: firstMapping.errors }),
            ),
            kind: "repair",
          }),
          (repair) =>
            Option.match(repair.answer, {
              onNone: (): Repaired => ({
                mapping: firstMapping,
                calls: [initialRecord, repair.record],
              }),
              onSome: (answer): Repaired => {
                const mapping = fromAssignAliases(answer.value, aliases);

                return {
                  mapping,
                  calls: [initialRecord, { ...repair.record, aliasErrors: mapping.errors.length }],
                };
              },
            }),
        ),
      onFalse: () => Effect.succeed<Repaired>({ mapping: firstMapping, calls: [initialRecord] }),
    });
    const placements = placementsOf(repaired.mapping, request);

    yield* record(repaired.calls, repaired.mapping.unplacedIds.length);

    return {
      result: {
        placements,
        escalated: [
          ...repaired.mapping.unplacedIds,
          ...Array.filterMap(placements, ({ messageId, provisional }) =>
            Option.liftPredicate(messageId, () => provisional),
          ),
        ],
      },
      failedIds: repaired.mapping.unplacedIds,
      newConversations: repaired.mapping.output.newConversations,
    } satisfies BackfillAnswer;
  });
