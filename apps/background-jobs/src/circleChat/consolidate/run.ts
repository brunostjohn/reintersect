import type { ConsolidateOutput } from "@reintersect/chat-structuring/contract";
import type { CircleSkipReason } from "#circleChat/types";
import type { ConsolidationAliases } from "./gates.ts";
import type { ConsolidateAnswer } from "./prompt.ts";
import { Array, Clock, Effect, Either, HashSet, Option, pipe, Record } from "effect";
import { runCircleTask } from "#circleChat/circleTask";
import { cardMessageIds, writeCircleTaskLog } from "#circleChat/circleTaskLog";
import { structuringSettings } from "#circleChat/config";
import { openCircle } from "#circleChat/place/circle";
import { structuringCacheKey } from "#circleChat/prompts/cache";
import { loadTaskRoute } from "#circleChat/route/config";
import { connectedCirclePeerId } from "#services/connectedCircles";
import { reviewConsolidation } from "./gates.ts";
import { loadConsolidationDay } from "./load.ts";
import {
  CONSOLIDATE_PROMPT_NAME,
  ConsolidateAnswerSchema,
  consolidatePromptParts,
  STRUCTURING_CONSOLIDATE_PROMPT_VERSION,
} from "./prompt.ts";

export type ConsolidationResult =
  | { readonly _tag: "Skipped"; readonly reason: CircleSkipReason | "quiet_day" }
  | { readonly _tag: "Suggested"; readonly output: ConsolidateOutput };

export interface RunConsolidationOptions {
  readonly teamId: string;
  readonly requestKey: string;
  readonly day: string;
}

const EMPTY_OUTPUT: ConsolidateOutput = { merges: [], splits: [], renames: [] };

const logSuggestions = (options: RunConsolidationOptions, output: ConsolidateOutput) =>
  Effect.logInfo("Circle structure consolidation suggestions", {
    teamId: options.teamId,
    day: options.day,
    requestKey: options.requestKey,
    merges: Array.map(output.merges, ({ conversationIds, intoId }) => ({
      conversationIds,
      intoId,
    })),
    splits: Array.map(output.splits, ({ conversationId, fromMessageId }) => ({
      conversationId,
      fromMessageId,
    })),
    renames: Array.map(output.renames, ({ conversationId }) => ({ conversationId })),
  });

export const runConsolidation = Effect.fn("circleChat.consolidate.run")(function* (
  options: RunConsolidationOptions,
) {
  const settings = yield* structuringSettings;
  const nowMs = yield* Clock.currentTimeMillis;

  const opened = yield* openCircle(options.teamId);

  if (Either.isLeft(opened)) {
    return { _tag: "Skipped", reason: opened.left } satisfies ConsolidationResult;
  }

  const circle = opened.right;
  const loaded = yield* loadConsolidationDay({
    teamId: circle.teamId,
    dayStartMs: Date.parse(`${options.day}T00:00:00.000Z`),
    sources: settings.sources,
  });

  if (!Array.isNonEmptyReadonlyArray(loaded.messages)) {
    return { _tag: "Skipped", reason: "quiet_day" } satisfies ConsolidationResult;
  }

  const cardAliases = Array.map(
    loaded.cards,
    ({ card }, index) => [`C${index + 1}`, card] as const,
  );
  const aliasOfCard = new Map(Array.map(cardAliases, ([alias, card]) => [card.id, alias] as const));
  const messageAliases = Array.map(
    loaded.messages,
    (row, index) => [`M${index + 1}`, row] as const,
  );
  const firstToday = pipe(
    loaded.cards,
    Array.filter(({ startedToday }) => startedToday),
    Array.filterMap(({ card }) =>
      Array.findFirst(loaded.messages, ({ postId }) => postId === card.id),
    ),
    Array.map(({ message }) => message.id),
  );
  const aliases: ConsolidationAliases = {
    cards: new Map(Array.map(cardAliases, ([alias, card]) => [alias, card.id] as const)),
    messages: new Map(
      Array.map(
        messageAliases,
        ([alias, row]) => [alias, { id: row.message.id, postId: row.postId ?? "" }] as const,
      ),
    ),
    firstMessages: HashSet.fromIterable(firstToday),
    personTitled: HashSet.fromIterable(
      Array.filterMap(loaded.cards, ({ card, personTitled }) =>
        Option.liftPredicate(card.id, () => personTitled),
      ),
    ),
    titles: new Map(Array.map(loaded.cards, ({ card }) => [card.id, card.title] as const)),
  };
  const review = (answer: ConsolidateAnswer) => reviewConsolidation(answer, aliases);
  const route = yield* loadTaskRoute("consolidate");
  const connected = yield* connectedCirclePeerId(circle.teamId);
  const promptOptions = {
    day: options.day,
    cards: cardAliases,
    messages: Array.map(
      messageAliases,
      ([alias, row]) => [alias, row.message, aliasOfCard.get(row.postId ?? "") ?? ""] as const,
    ),
    people: loaded.people,
    at: new Date(nowMs).toISOString(),
  };
  const privacy =
    Option.isSome(connected) ||
    Array.some(loaded.messages, ({ message }) => message.source !== "native");
  const result = yield* runCircleTask({
    spec: {
      schema: ConsolidateAnswerSchema,
      prompt: {
        ...consolidatePromptParts(promptOptions),
        cacheKey: structuringCacheKey({ task: "consolidate", scopeId: circle.teamId }),
      },
      promptName: CONSOLIDATE_PROMPT_NAME,
      promptVersion: STRUCTURING_CONSOLIDATE_PROMPT_VERSION,
      problems: (answer) => review(answer).problems,
    },
    route,
    context: {
      organizationId: circle.organizationId,
      teamId: circle.teamId,
      task: "consolidate",
      role: "primary",
      pass: "nightly",
    },
    requestKey: options.requestKey,
    privacy,
  });
  const reviewed = Option.map(result.answer, (answer) => review(answer).output);
  const cards = Array.map(loaded.cards, ({ card }) => card);

  yield* writeCircleTaskLog({
    subject: {
      teamId: circle.teamId,
      task: "consolidate",
      pass: "nightly",
      requestKey: options.requestKey,
      day: options.day,
      promptName: CONSOLIDATE_PROMPT_NAME,
      promptVersion: STRUCTURING_CONSOLIDATE_PROMPT_VERSION,
      privacy,
      postIds: Array.map(cards, ({ id }) => id),
      messageIds: Array.dedupe([
        ...Array.map(loaded.messages, ({ message }) => message.id),
        ...cardMessageIds(cards),
      ]),
      aliases: {
        cards: Record.fromEntries(aliases.cards),
        messages: Record.map(Record.fromEntries(aliases.messages), ({ id }) => id),
      },
      input: {
        ...promptOptions,
        cards: Array.map(cardAliases, ([alias, card]) => ({ alias, card })),
        messages: Array.map(promptOptions.messages, ([alias, message, cardAlias]) => ({
          alias,
          message,
          cardAlias,
        })),
      },
    },
    result,
    reviewed,
  });

  const output = Option.getOrElse(reviewed, () => EMPTY_OUTPUT);

  yield* logSuggestions(options, output);

  return { _tag: "Suggested", output } satisfies ConsolidationResult;
});
