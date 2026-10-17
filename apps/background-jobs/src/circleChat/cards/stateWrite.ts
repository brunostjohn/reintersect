import type { SettledOutput, StatusOutput } from "@reintersect/chat-structuring/contract";
import type { SettledTrigger } from "@reintersect/chat-structuring/status";
import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { CardUpdate } from "@reintersect/zero/mutations";
import type { AgreedJevCheck } from "#circleChat/agreed/types";
import type { ConfirmedAgreement } from "#circleChat/cards/inference";
import type { ResolvedCardStatus } from "#circleChat/cards/resolve";
import type { LoggedCardRun } from "#circleChat/cards/tasks";
import type { CardContext } from "#circleChat/cards/types";
import { evidenceTimeMs } from "@reintersect/chat-structuring/status";
import { Array, Clock, Effect, Option } from "effect";
import { captureCardOutcomes } from "#circleChat/cards/analytics";
import { applyCardChanges, readCardAfterRefresh } from "#circleChat/cards/apply";
import { settleCardTaskOutcomes } from "#circleChat/cards/log";
import { cardTaskOutcomes, overriddenTasks } from "#circleChat/cards/logRows";
import { refreshCause } from "#circleChat/cards/provenance";
import { cardUpdateLanded } from "#circleChat/cards/readBack";
import { isRoomWait, machinePhaseChange, whyText } from "#circleChat/cards/status";

const whyOf = (resolved: ResolvedCardStatus, agreement: Option.Option<ConfirmedAgreement>) => ({
  whyMessageId: Option.map(resolved.whyMessage, ({ id }) => id),
  why: Option.orElse(
    Option.flatMap(
      Option.filter(agreement, () => Option.exists(resolved.change, ({ to }) => to === "agreed")),
      ({ output }) => whyText(output.statement),
    ),
    () => Option.flatMap(resolved.whyMessage, ({ text }) => whyText(text)),
  ),
});

const newestCitedAtMs = (context: CardContext, messageIds: ReadonlyArray<string>) =>
  Option.map(
    Array.findLast(context.messages, ({ id }) => Array.contains(messageIds, id)),
    ({ createdAt }) => Date.parse(createdAt),
  );

export interface StateModelOutputs {
  readonly status: Option.Option<StatusOutput>;
  readonly settled: Option.Option<SettledOutput>;
  readonly agreement: Option.Option<ConfirmedAgreement>;
  readonly secondKey: Option.Option<AgreedJevCheck>;
  readonly trigger: Option.Option<SettledTrigger>;
  readonly runs: ReadonlyArray<LoggedCardRun<unknown>>;
}

export const NO_MODEL_OUTPUTS: StateModelOutputs = {
  status: Option.none(),
  settled: Option.none(),
  agreement: Option.none(),
  secondKey: Option.none(),
  trigger: Option.none(),
  runs: [],
};

export interface WriteCardStateOptions {
  readonly context: CardContext;
  readonly requestKey: string;
  readonly resolved: ResolvedCardStatus;
  readonly outputs: StateModelOutputs;
  readonly revision: Option.Option<number>;
  readonly fromPhase: ConversationPhase;
}

const cardUpdateOf = ({ context, resolved, outputs }: WriteCardStateOptions, revision: number) =>
  ({
    postId: context.card.id,
    revision,
    openQuestions: context.asks.openQuestions,
    ...Option.match(resolved.recorded, {
      onNone: () => ({}),
      onSome: ({ candidate, output }) => ({
        agreedStatement: output.statement.trim(),
        agreedMessageId: candidate.proposalId,
        agreedEvidenceMessageIds: output.evidenceMessageIds,
        agreedProposalScore: Option.getOrNull(
          Option.flatMap(outputs.secondKey, ({ answers }) =>
            Option.map(Option.fromNullable(answers), ({ proposal }) => proposal),
          ),
        ),
      }),
    }),
  }) satisfies CardUpdate;

export const writeCardState = Effect.fn("circleChat.cards.writeState")(function* (
  options: WriteCardStateOptions,
) {
  const { context, requestKey, resolved, outputs, revision, fromPhase } = options;
  const postId = context.card.id;
  const { change } = resolved;
  const phaseChange = Option.map(change, (statusChange) =>
    machinePhaseChange({
      postId,
      change: statusChange,
      ...refreshCause({ change: statusChange, inferred: resolved.inferred, requestKey }),
      evidenceAtMs: evidenceTimeMs(statusChange.cause),
      circleStatusId: resolved.circleStatusId,
      evidenceMessageIds: resolved.evidenceMessageIds,
      ...whyOf(resolved, outputs.agreement),
    }),
  );
  const update = Option.map(revision, (next) => cardUpdateOf(options, next));
  const applied = yield* applyCardChanges({
    circle: context.circle,
    requestKey,
    authors: context.rows,
    cardUpdates: Option.toArray(update),
    phaseChange,
  });
  const writtenAtMs = yield* Clock.currentTimeMillis;

  const card = Option.flatten(
    yield* Effect.transposeMapOption(update, () => readCardAfterRefresh(postId)),
  );
  const cardApplied = Option.exists(update, (next) => cardUpdateLanded(card, next));
  const statusApplied = Option.isNone(phaseChange) || applied.phaseChanged;

  yield* Effect.transposeMapOption(update, (next) =>
    settleCardTaskOutcomes({
      requestKey,
      postId,
      outcomes: cardTaskOutcomes({
        runs: outputs.runs,
        update: next,
        card,
        statusApplied,
        overridden: overriddenTasks({
          status: outputs.status,
          settled: outputs.settled,
          statusSet: context.statusSet,
          finalPhase: Option.match(change, {
            onNone: () => context.state.phase,
            onSome: ({ to }) => to,
          }),
          agreementHeld:
            Option.isSome(resolved.recorded) ||
            Option.exists(
              outputs.agreement,
              ({ candidate }) => candidate.proposalId === context.state.agreedMessageId,
            ),
        }),
      }),
    }),
  );
  yield* captureCardOutcomes({
    circle: context.circle,
    member: applied.ctx,
    postId,
    agreementSource: "chat",
    statusChange: Option.filter(
      Option.zipWith(change, phaseChange, (statusChange, { changeId, cause, evidenceAt }) => ({
        from: fromPhase,
        to: statusChange.to,
        cause,
        changeId,
        waitingOnRoom: isRoomWait(statusChange),
        latencyMs: Option.some(Math.max(0, writtenAtMs - evidenceAt)),
      })),
      ({ from, to }) => applied.phaseChanged && from !== to,
    ),
    agreement: Option.map(
      Option.filter(resolved.recorded, () => cardApplied && statusApplied),
      ({ candidate }) => candidate.proposalId,
    ),
    trigger: outputs.trigger,
    agreementLatencyMs: Option.flatMap(
      Option.filter(resolved.recorded, () => cardApplied && statusApplied),
      ({ candidate }) =>
        Option.map(newestCitedAtMs(context, candidate.evidenceMessageIds), (citedAtMs) =>
          Math.max(0, writtenAtMs - citedAtMs),
        ),
    ),
  });

  return {
    phaseChanged: applied.phaseChanged,
    cardApplied,
    to: Option.filter(
      Option.map(change, ({ to }) => to),
      () => applied.phaseChanged,
    ),
  };
});
