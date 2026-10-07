import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { AIProviderCause, AiGenerationError } from "@reintersect/effect/errors";
import type { UIMessageStreamWriter } from "ai";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { TurnUser } from "#ai/agentTurnContext";
import type { AgentErrorData, AgentUIMessage } from "#exports/ai/index";
import type { HarnessLimitScope } from "./harnessAccountSignalReading";
import type { HarnessSwapStep, HarnessSwitchPlan } from "./harnessAccountSwitch";
import type {
  HarnessAccountSwapState,
  HarnessAccountSwapTurn,
  HarnessSettlingAccount,
  HarnessSwitchNote,
  HarnessTurn,
} from "./types";
import { classifyGenerationCause } from "@reintersect/effect/ai";
import { modelFamily } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Data, Effect, HashSet, Match, Option, Ref, Stream } from "effect";
import { AGENT_ERROR_PART_ID } from "#exports/ai/index";
import { exhaustedAccountsFailure } from "./harnessAccountLimits";
import { familyOf, HarnessAccountDecision } from "./harnessAccountSignalReading";
import { harnessSignalResets, observeHarnessAccountSignal } from "./harnessAccountSignals";
import { announceSwitch, switchEarly, switchToNextAccount } from "./harnessAccountSwitch";
import { markHarnessAccount } from "./harnessCredentials";

type Recovery = Data.TaggedEnum<{
  Continue: Record<never, never>;
  Fail: { readonly error: AiGenerationError };
}>;

const Recovery = Data.taggedEnum<Recovery>();

const ownFamily = (turn: HarnessAccountSwapTurn) => modelFamily(turn.provider, turn.modelId);

const movesTurn = (turn: HarnessAccountSwapTurn, scope: HarnessLimitScope) =>
  Option.match(familyOf(scope), {
    onNone: () => true,
    onSome: (family) => Option.contains(ownFamily(turn), family),
  });

const firstSeen = (seen: Ref.Ref<HashSet.HashSet<string>>, accountRowId: string) =>
  Ref.modify(seen, (ids) => [!HashSet.has(ids, accountRowId), HashSet.add(ids, accountRowId)]);

interface LimitSwitchOptions extends HarnessSwapStep {
  readonly scope: HarnessLimitScope;
}

const switchForLimit = Effect.fn("harness.switchForLimit")(function* ({
  turn,
  state,
  scope,
}: LimitSwitchOptions) {
  const current = yield* turn.credential.currentAccount;

  if (!(yield* firstSeen(state.limitActed, current))) return;

  const switched = yield* switchToNextAccount({ turn, state, reason: "limit", scope });

  yield* Option.match(switched, {
    onSome: (note) => Ref.set(state.limitSwitchNote, Option.some(note)),
    onNone: () => Ref.set(state.limitedWithoutSwitch, Option.some(scope)),
  });
});

const switchBeforeLimit = Effect.fn("harness.switchBeforeLimit")(function* ({
  turn,
  state,
}: HarnessSwapStep) {
  const current = yield* turn.credential.currentAccount;

  if (turn.kind !== "claudeCode") return;
  if (!(yield* firstSeen(state.earlyChecked, current))) return;

  yield* switchEarly({ turn, state });
});

interface ObserveOptions extends HarnessSwapStep {
  readonly raw: unknown;
}

interface SignalResetsOptions {
  readonly state: HarnessAccountSwapState;
  readonly resets: HashSet.HashSet<number>;
}

const echoesPreviousAccount = ({ state, resets }: SignalResetsOptions) =>
  Effect.zipWith(Clock.currentTimeMillis, Ref.get(state.settling), (now, settling) =>
    Option.exists(
      settling,
      (previous) =>
        now < previous.until &&
        (HashSet.size(resets) === 0 || HashSet.isSubset(resets, previous.resets)),
    ),
  );

const actOnSignal = ({ turn, state, raw }: ObserveOptions) =>
  turn.credential.currentAccount.pipe(
    Effect.flatMap((accountRowId) =>
      observeHarnessAccountSignal({
        userId: turn.user.userId,
        kind: turn.kind,
        accountRowId,
        conversationId: turn.conversationId,
        modelId: turn.modelId,
        raw,
      }),
    ),
    Effect.flatMap(
      HarnessAccountDecision.$match({
        Continue: () => Effect.void,
        SwitchEarly: () => switchBeforeLimit({ turn, state }),
        Limited: ({ scope }) =>
          Effect.when(switchForLimit({ turn, state, scope }), () => movesTurn(turn, scope)),
      }),
    ),
  );

const observeSignal = ({ turn, state, raw }: ObserveOptions) =>
  Effect.transposeMapOption(harnessSignalResets(raw, ownFamily(turn)), (resets) =>
    Effect.unlessEffect(
      Ref.update(state.accountResets, HashSet.union(resets)).pipe(
        Effect.zipRight(actOnSignal({ turn, state, raw })),
      ),
      echoesPreviousAccount({ state, resets }),
    ),
  ).pipe(
    logAndIgnoreFailure({
      label: "Failed to act on the agent's account signal",
      context: { conversationId: turn.conversationId },
    }),
  );

const failureSwitch = (turn: HarnessAccountSwapTurn) => (cause: AIProviderCause) =>
  Match.value(cause).pipe(
    Match.tag("AIProviderUsageLimitReachedCause", ({ scope }) =>
      Option.some<HarnessSwitchPlan>({
        reason: "limit",
        scope: Option.match(
          Option.filter(ownFamily(turn), () => scope === "model"),
          {
            onNone: (): HarnessLimitScope => "account",
            onSome: (family): HarnessLimitScope => ({ modelFamily: family }),
          },
        ),
      }),
    ),
    Match.tag("AIProviderCredentialsRejectedCause", () =>
      Option.some<HarnessSwitchPlan>({ reason: "revoked", scope: "account" }),
    ),
    Match.orElse(() => Option.none<HarnessSwitchPlan>()),
  );

const continueOn = (turn: HarnessAccountSwapTurn, note: HarnessSwitchNote) =>
  announceSwitch(turn, note).pipe(Effect.as(Recovery.Continue()));

interface RecoverOptions extends HarnessSwapStep {
  readonly error: AiGenerationError;
}

const recover = Effect.fn("harness.recoverAccountFailure")(function* ({
  turn,
  state,
  error,
}: RecoverOptions) {
  yield* Ref.set(state.failureMarked, false);

  const pending = yield* Ref.getAndSet(state.limitSwitchNote, Option.none<HarnessSwitchNote>());

  if (Option.isSome(pending)) return yield* continueOn(turn, pending.value);

  const now = yield* Clock.currentTimeMillis;
  const cause = classifyGenerationCause({ cause: error.cause, provider: turn.provider, now });
  const limited = yield* Ref.getAndSet(state.limitedWithoutSwitch, Option.none());
  const plan = Option.flatMap(cause, failureSwitch(turn)).pipe(
    Option.orElse(() => Option.map(limited, (scope) => ({ reason: "limit" as const, scope }))),
  );

  if (Option.isNone(plan)) return Recovery.Fail({ error });

  yield* Effect.transposeMapOption(cause, (failure) =>
    turn.credential.markCurrent({ modelId: turn.modelId, cause: failure }),
  );
  yield* Ref.set(state.failureMarked, true);

  const switched = yield* switchToNextAccount({ turn, state, ...plan.value });

  if (Option.isSome(switched)) return yield* continueOn(turn, switched.value);
  if (plan.value.reason === "revoked") return Recovery.Fail({ error });

  return Recovery.Fail({
    error: yield* exhaustedAccountsFailure({ turn, state, cause, scope: plan.value.scope }),
  });
});

const recoverOrFail = (live: Option.Option<HarnessSwapStep>, error: AiGenerationError) =>
  Effect.transposeMapOption(live, (step) => recover({ ...step, error })).pipe(
    Effect.map(Option.getOrElse(() => Recovery.Fail({ error }))),
  );

type RecoverServices = Effect.Effect.Context<ReturnType<typeof recover>>;

const continueAcross =
  (live: Option.Option<HarnessSwapStep>) =>
  <A, R>(
    chunks: Stream.Stream<A, AiGenerationError, R>,
    next: Effect.Effect<Stream.Stream<A, AiGenerationError, R>, AiGenerationError, R>,
  ): Stream.Stream<A, AiGenerationError, R | RecoverServices> =>
    Stream.catchAll(chunks, (error) =>
      Stream.unwrap(
        Effect.map(
          recoverOrFail(live, error),
          Recovery.$match({
            Continue: () => continueAcross(live)(Stream.unwrap(next), next),
            Fail: ({ error: failure }) => Stream.fail(failure),
          }),
        ),
      ),
    );

interface SettleOptions extends HarnessSwapStep {
  readonly end: AgentStreamEnd;
}

const settleLive = Effect.fn("harness.settleAccountSwap")(function* ({
  turn,
  state,
  end,
}: SettleOptions) {
  if (end._tag !== "failed") return;

  const marked = yield* Ref.get(state.failureMarked);
  const card = yield* Ref.get(state.resumeCard);

  yield* Effect.transposeMapOption(
    Option.filter(end.providerCause, () => !marked),
    (cause) => turn.credential.markCurrent({ modelId: turn.modelId, cause }),
  );
  yield* Effect.transposeMapOption(card, (data) =>
    Effect.sync(() =>
      turn.writer.write({ type: "data-agentError", id: AGENT_ERROR_PART_ID, data }),
    ),
  );
});

export interface MakeHarnessAccountSwapOptions {
  readonly turn: HarnessTurn;
  readonly kind: HarnessKind;
  readonly user: TurnUser;
  readonly conversationId: string;
  readonly streamId: string;
  readonly modelId: string;
  readonly writer: UIMessageStreamWriter<AgentUIMessage>;
  readonly replyMessageId: Ref.Ref<string>;
  readonly priorFailure: Option.Option<AgentErrorData>;
}

export const makeHarnessAccountSwap = Effect.fn("harness.makeAccountSwap")(function* ({
  turn: harnessTurn,
  ...options
}: MakeHarnessAccountSwapOptions) {
  const state: HarnessAccountSwapState = {
    tried: yield* Ref.make(HashSet.fromIterable(Option.toArray(harnessTurn.accountRowId))),
    switches: yield* Ref.make(0),
    earlyChecked: yield* Ref.make(HashSet.empty<string>()),
    limitActed: yield* Ref.make(HashSet.empty<string>()),
    limitSwitchNote: yield* Ref.make(Option.none<HarnessSwitchNote>()),
    limitedWithoutSwitch: yield* Ref.make(Option.none<HarnessLimitScope>()),
    accountResets: yield* Ref.make(HashSet.empty<number>()),
    settling: yield* Ref.make(Option.none<HarnessSettlingAccount>()),
    failureMarked: yield* Ref.make(false),
    resumeCard: yield* Ref.make(Option.none<AgentErrorData>()),
  };
  const live = Option.map(
    Option.fromNullable(harnessTurn.credential),
    (credential): HarnessSwapStep => ({
      state,
      turn: {
        ...options,
        provider: harnessTurn.provider,
        credential,
        harnessSandbox: harnessTurn.harnessSandbox,
      },
    }),
  );

  return {
    observe: (raw: unknown) =>
      Effect.transposeMapOption(live, (step) => observeSignal({ ...step, raw })),
    continueAcross: continueAcross(live),
    settle: (end: AgentStreamEnd) =>
      Effect.gen(function* () {
        if (Option.isSome(live)) return yield* settleLive({ ...live.value, end });

        yield* Effect.transposeMapOption(
          Option.all({
            accountRowId: harnessTurn.accountRowId,
            cause: end._tag === "failed" ? end.providerCause : Option.none(),
          }),
          ({ accountRowId, cause }) =>
            markHarnessAccount({
              userId: options.user.userId,
              kind: options.kind,
              accountRowId,
              modelId: options.modelId,
              cause,
            }),
        );
      }),
  };
});
