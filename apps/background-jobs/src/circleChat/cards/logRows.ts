import type {
  SettledOutput,
  StatusOutput,
  StatusPhase,
  StatusSet,
} from "@reintersect/chat-structuring/contract";
import type { ConversationChangeSource } from "@reintersect/effect/schema/circleChat";
import type { AgreedJevCheck } from "#circleChat/agreed/types";
import type { CardTaskLogRow, SettledCardTask } from "#circleChat/cards/log";
import type { CardTaskAttempt } from "#circleChat/cards/task";
import type { LoggedCardRun } from "#circleChat/cards/tasks";
import type { CardTaskKind, CardTaskOutcome } from "#circleChat/cards/types";
import type { ProviderRoute, RouteRole } from "#circleChat/route/types";
import { createId } from "@paralleldrive/cuid2";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { phaseOfStatus } from "@reintersect/chat-structuring/status";
import { Array, Match, Option, Predicate } from "effect";

const FRONTIER_PIPELINE = "frontier";

export interface CardRowContext {
  readonly teamId: string;
  readonly postId: string;
  readonly requestKey: string;
  readonly revision: number;
}

interface RowOptions {
  readonly context: CardRowContext;
  readonly logged: LoggedCardRun<unknown>;
  readonly role: RouteRole;
  readonly outcome: CardTaskOutcome;
  readonly secondKey: Option.Option<AgreedJevCheck>;
}

const JEV_REASON_PREFIX = "jev_";

interface SecondKeyHold {
  readonly outcome: CardTaskOutcome;
  readonly reason: string;
}

const heldBySecondKey = (secondKey: Option.Option<AgreedJevCheck>) =>
  Option.flatMap(secondKey, ({ outcome, reason }) =>
    Match.value(outcome).pipe(
      Match.when("accepted", () => Option.none<SecondKeyHold>()),
      Match.when("rejected", () =>
        Option.some<SecondKeyHold>({
          outcome: "overridden",
          reason: `${JEV_REASON_PREFIX}rejected`,
        }),
      ),
      Match.orElse((held) =>
        Option.some<SecondKeyHold>({
          outcome: held,
          reason: `${JEV_REASON_PREFIX}${reason ?? held}`,
        }),
      ),
    ),
  );

const outputJson = (value: unknown, secondKey: Option.Option<AgreedJevCheck>) =>
  JSON.stringify(
    Option.match(secondKey, {
      onNone: () => value,
      onSome: (jev) => (Predicate.isRecord(value) ? { ...value, jev } : { value, jev }),
    }),
  );

const baseRow = ({ context, logged, role }: RowOptions) => ({
  id: createId(),
  teamId: context.teamId,
  postId: context.postId,
  cardRevision: context.revision,
  task: logged.task,
  role,
  requestKey: context.requestKey,
  pipeline: FRONTIER_PIPELINE,
  promptVersion: logged.promptVersion,
  rulesVersion: RULES_VERSION,
  contractVersion: STRUCTURING_CONTRACT_VERSION,
  input: JSON.stringify(logged.input),
});

const servedTierInput = (input: unknown, { tier }: ProviderRoute) =>
  tier === undefined || !Predicate.isRecord(input)
    ? {}
    : { input: JSON.stringify({ ...input, serviceTier: tier }) };

const attemptRow = (options: RowOptions, attempt: CardTaskAttempt<unknown>): CardTaskLogRow => {
  const held = heldBySecondKey(options.secondKey);
  const reasons = Array.getSomes([
    attempt.fallbackReason,
    Option.map(held, ({ reason }) => reason),
  ]);

  return {
    ...baseRow(options),
    ...servedTierInput(options.logged.input, attempt.route),
    provider: attempt.route.provider,
    model: attempt.route.model,
    firstOutput: Option.getOrNull(Option.map(attempt.first, (value) => JSON.stringify(value))),
    firstProblems: attempt.firstProblems,
    output: Option.getOrNull(
      Option.map(attempt.last, (value) => outputJson(value, options.secondKey)),
    ),
    problems: attempt.problems,
    repaired: attempt.repaired,
    outcome: Option.isSome(attempt.output)
      ? Option.match(held, { onNone: () => options.outcome, onSome: ({ outcome }) => outcome })
      : "failed",
    fallbackReason: Array.isNonEmptyReadonlyArray(reasons) ? Array.join(reasons, ", ") : null,
    latencyMs: attempt.latencyMs,
    costUsd: Option.getOrNull(attempt.costUsd),
  };
};

const blankRow = (options: RowOptions, provider: string): CardTaskLogRow => ({
  ...baseRow(options),
  provider,
  model: null,
  firstOutput: null,
  firstProblems: [],
  output: null,
  problems: [],
  repaired: false,
  outcome: options.outcome,
  fallbackReason: null,
  latencyMs: null,
  costUsd: null,
});

export const cardTaskRows = (context: CardRowContext, logged: LoggedCardRun<unknown>) => {
  const as = (role: RouteRole, outcome: CardTaskOutcome): RowOptions => ({
    context,
    logged,
    role,
    outcome,
    secondKey: role === "primary" ? logged.secondKey : Option.none(),
  });

  return [
    Option.match(logged.run.primary, {
      onNone: () => blankRow(as("primary", "failed"), "none"),
      onSome: (attempt) => attemptRow(as("primary", "logged"), attempt),
    }),
    ...Option.toArray(
      Option.map(logged.run.shadow, (shadow) =>
        Match.value(shadow).pipe(
          Match.tagsExhaustive({
            Ran: ({ attempt }) => attemptRow(as("shadow", "logged"), attempt),
            Unavailable: ({ route }) => blankRow(as("shadow", "unavailable"), route.provider),
            Failed: ({ route }) => blankRow(as("shadow", "failed"), route.provider),
          }),
        ),
      ),
    ),
  ];
};

export interface CardReadBack {
  readonly revision: number;
  readonly titleSource: ConversationChangeSource;
}

export interface CardOutcomesOptions {
  readonly runs: ReadonlyArray<LoggedCardRun<unknown>>;
  readonly revision: number;
  readonly card: Option.Option<CardReadBack>;
  readonly statusApplied: boolean;
  readonly overridden: ReadonlyArray<CardTaskKind>;
}

export const cardTaskOutcomes = ({
  runs,
  revision,
  card,
  statusApplied,
  overridden,
}: CardOutcomesOptions) => {
  const cardApplied = Option.exists(card, (row) => row.revision === revision);
  const personTitle = Option.exists(card, ({ titleSource }) => titleSource === "person");
  const taken = (task: CardTaskKind): CardTaskOutcome =>
    Array.contains(overridden, task) ? "overridden" : "applied";

  return Array.map(runs, ({ task }): SettledCardTask => {
    if (task === "status") return { task, outcome: statusApplied ? taken(task) : "skipped_person" };
    if (!cardApplied) return { task, outcome: "stale" };

    return { task, outcome: task === "title" && personTitle ? "skipped_person" : taken(task) };
  });
};

export interface OverriddenTasksOptions {
  readonly status: Option.Option<StatusOutput>;
  readonly settled: Option.Option<SettledOutput>;
  readonly statusSet: StatusSet;
  readonly finalPhase: StatusPhase;
  readonly agreementHeld: boolean;
}

export const overriddenTasks = ({
  status,
  settled,
  statusSet,
  finalPhase,
  agreementHeld,
}: OverriddenTasksOptions) =>
  Array.getSomes([
    Option.as(
      Option.filter(
        status,
        ({ statusId }) => !Option.contains(phaseOfStatus(statusSet, statusId), finalPhase),
      ),
      "status" as const,
    ),
    Option.as(
      Option.filter(settled, ({ agreed }) => agreed && !agreementHeld),
      "settled" as const,
    ),
  ]);
