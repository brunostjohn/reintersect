import type { CardItem } from "#evals/structuring/cards/items";
import type { PlannedCall } from "#evals/structuring/frontier/estimate";
import type { CardPromptInput } from "#evals/structuring/frontier/prompts";
import type { CardEvalRoutes } from "#evals/structuring/routes";
import type { CardTaskRunOptions } from "#evals/structuring/types";
import { Array, Effect, Option, Schema } from "effect";
import { cardItems } from "#evals/structuring/cards/items";
import { reportCards } from "#evals/structuring/cards/run";
import { cardRow } from "#evals/structuring/cards/score";
import { cardFor } from "#evals/structuring/cardTasks/conversation";
import {
  CARD_JUDGE_MODEL,
  CARD_JUDGE_REASONING,
  callModel,
  FRONTIER_CONCURRENCY,
  MESSAGE_WINDOW,
} from "#evals/structuring/frontier/call";
import { gatePaidRun } from "#evals/structuring/frontier/estimate";
import {
  judgePrompt,
  linePrompt,
  promptTranscript,
  STRUCTURING_EVAL_CARD_PROMPT_VERSION,
  STRUCTURING_EVAL_JUDGE_PROMPT_VERSION,
  titlePrompt,
} from "#evals/structuring/frontier/prompts";
import { loadCardEvalRoutes } from "#evals/structuring/routes";

const UNTITLED = "Untitled conversation";

const CARD_OUTPUT_TOKENS = 60;

const JUDGE_OUTPUT_TOKENS = 80;

const TitleTextSchema = Schema.Struct({ title: Schema.String });

const LineTextSchema = Schema.Struct({ line: Schema.String });

const JudgeSchema = Schema.Struct({
  sameMeaning: Schema.Literal(1, 2, 3, 4, 5),
  specific: Schema.Boolean,
});

const inputOf = (item: CardItem): CardPromptInput => {
  const messages = Array.takeRight(item.messages, MESSAGE_WINDOW);

  return {
    card: cardFor({
      id: item.conversation,
      title: item.field === "title" ? UNTITLED : item.title,
      messages: item.messages,
    }),
    messages,
    people: item.people,
    at: Array.lastNonEmpty(item.messages).createdAt,
  };
};

const writeCall = (item: CardItem, routes: CardEvalRoutes): PlannedCall => {
  const route = routes[item.field];

  return {
    label: item.field,
    model: route.model,
    reasoning: route.reasoning,
    prompt: item.field === "title" ? titlePrompt(inputOf(item)) : linePrompt(inputOf(item)),
    outputTokens: CARD_OUTPUT_TOKENS,
  };
};

const judgeCall = (item: CardItem, candidate: string): PlannedCall => ({
  label: "judge",
  model: CARD_JUDGE_MODEL,
  reasoning: CARD_JUDGE_REASONING,
  prompt: judgePrompt({
    field: item.field,
    gold: item.gold,
    candidate,
    transcript: promptTranscript(inputOf(item)),
  }),
  outputTokens: JUDGE_OUTPUT_TOKENS,
});

const written = (item: CardItem, routes: CardEvalRoutes) => {
  const shared = {
    call: writeCall(item, routes),
    promptName: `structuring_eval_${item.field}`,
    promptVersion: STRUCTURING_EVAL_CARD_PROMPT_VERSION,
  };

  return item.field === "title"
    ? Effect.map(callModel({ ...shared, schema: TitleTextSchema }), ({ value }) => value.title)
    : Effect.map(callModel({ ...shared, schema: LineTextSchema }), ({ value }) => value.line);
};

const judged = (item: CardItem, candidate: string) =>
  Effect.map(
    callModel({
      call: judgeCall(item, candidate),
      schema: JudgeSchema,
      promptName: "structuring_eval_card_judge",
      promptVersion: STRUCTURING_EVAL_JUDGE_PROMPT_VERSION,
    }),
    ({ value }) => value,
  );

export const cardsFrontierCalls = Effect.map(loadCardEvalRoutes, (routes) => {
  const items = cardItems();

  return [
    ...Array.map(items, (item) => writeCall(item, routes)),
    ...Array.map(items, (item) => judgeCall(item, item.gold)),
  ];
});

export const runCardsFrontier = Effect.fn("evals.structuring.cards.frontier")(function* (
  options: CardTaskRunOptions,
) {
  const items = cardItems();
  const routes = yield* loadCardEvalRoutes;

  yield* gatePaidRun({ calls: yield* cardsFrontierCalls, allowPaid: options.allowPaid });

  const rows = yield* Effect.forEach(
    items,
    (item) =>
      Effect.flatMap(written(item, routes), (candidate) =>
        Effect.map(judged(item, candidate), (judgement) =>
          cardRow({ item, predicted: candidate, judgement: Option.some(judgement) }),
        ),
      ),
    { concurrency: FRONTIER_CONCURRENCY },
  );

  return yield* reportCards({
    options,
    system: "frontier",
    rows,
    identity: {
      title: routes.title,
      line: routes.line,
      judge: { model: CARD_JUDGE_MODEL, reasoning: CARD_JUDGE_REASONING },
      prompt: STRUCTURING_EVAL_CARD_PROMPT_VERSION,
      judgePrompt: STRUCTURING_EVAL_JUDGE_PROMPT_VERSION,
    },
  });
});
