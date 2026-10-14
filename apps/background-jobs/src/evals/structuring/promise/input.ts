import type { ProviderRoute } from "#circleChat/route/types";
import type { PromisePromptInput, PromiseTarget } from "#dmExtras/promises/prompt";
import type { PromiseScope } from "#dmExtras/structure";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { PromiseExample } from "#evals/structuring/promise/types";
import { actOver } from "@reintersect/chat-structuring/status";
import { Array, Option, Record } from "effect";
import { cuedActs, withFlagged } from "#dmExtras/promises/gate";
import { promisePrompt } from "#dmExtras/promises/prompt";
import { promiseTargets, scopedPromiseTargets } from "#dmExtras/structure";

export const PROMISE_OUTPUT_OVERHEAD_TOKENS = 20;

export const PROMISE_OUTPUT_TOKENS_PER_TARGET = 90;

export const promiseScopeOf = (example: PromiseExample): PromiseScope => ({
  open: Array.map(example.stored, ({ alias, ownerId, counterpartIds, text, dueAt, saidAt }) => ({
    alias,
    ownerId,
    counterpartIds,
    text,
    dueAt,
    saidAt,
    conversationId: null,
  })),
  conversationOf: {},
});

const scopedOf = (example: PromiseExample) => {
  const scope = promiseScopeOf(example);

  return scopedPromiseTargets({
    targets: promiseTargets({
      acted: withFlagged(cuedActs(actOver(example.messages)), example.doorFlagged),
      cursor: Option.none(),
      changeGate: "cue",
      ...scope,
    }),
    ...scope,
  });
};

export const promiseTargetsOf = (example: PromiseExample) => scopedOf(example).targets;

export const labelledChangesOf = (example: PromiseExample) => {
  const targets = promiseTargetsOf(example);
  const targetOf = (messageId: string) =>
    Array.findFirst(targets, ({ message }) => message.id === messageId);
  const isShown = (messageId: string) => Option.isSome(targetOf(messageId));

  return [
    ...Array.filterMap(example.stored, ({ alias, expected }) =>
      Option.map(Option.fromNullable(expected), ({ messageId }) => ({
        where: alias,
        reachable: Option.exists(targetOf(messageId), ({ canChange, canRelease }) =>
          Array.contains([...canChange, ...canRelease], alias),
        ),
      })),
    ),
    ...Array.map(example.closed, ({ messageId, closedMessageId }) => ({
      where: messageId,
      reachable: isShown(messageId) && isShown(closedMessageId),
    })),
    ...Array.filterMap(example.gold, ({ messageId, replacesMessageId }) =>
      Option.map(Option.fromNullable(replacesMessageId), (replacedMessageId) => ({
        where: messageId,
        reachable: isShown(messageId) && isShown(replacedMessageId),
      })),
    ),
  ];
};

const timeZonesFor = (example: PromiseExample, targets: ReadonlyArray<PromiseTarget>) =>
  example.source === "circleChat"
    ? Record.filter(example.timeZones, (_, personId) =>
        Array.some(targets, ({ message }) => message.authorId === personId),
      )
    : example.timeZones;

export const promiseInputOf = (example: PromiseExample): Option.Option<PromisePromptInput> => {
  const { targets, openPromises } = scopedOf(example);

  return Option.map(Option.liftPredicate(targets, Array.isNonEmptyReadonlyArray), (kept) => ({
    source: example.source,
    at: example.at,
    people: example.people,
    timeZones: timeZonesFor(example, kept),
    targets: kept,
    openPromises,
  }));
};

export interface PlannedPromiseCallsOptions {
  readonly examples: ReadonlyArray<PromiseExample>;
  readonly route: ProviderRoute;
  readonly label: string;
}

export const plannedPromiseCalls = ({ examples, route, label }: PlannedPromiseCallsOptions) =>
  Array.filterMap(examples, (example) =>
    Option.map(
      promiseInputOf(example),
      (input): PlannedCall => ({
        label,
        model: route.model,
        reasoning: route.reasoning,
        prompt: promisePrompt(input),
        outputTokens:
          PROMISE_OUTPUT_OVERHEAD_TOKENS + PROMISE_OUTPUT_TOKENS_PER_TARGET * input.targets.length,
      }),
    ),
  );
