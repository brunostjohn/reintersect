import type { CardRow } from "#evals/structuring/cards/score";
import type { CardTaskRunOptions } from "#evals/structuring/types";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import { Array, Console, Effect, Option, Order } from "effect";
import { suiteDirectory, timestampedName, writeRunArtifact } from "#evals/structuring/artifacts";
import { cardItems } from "#evals/structuring/cards/items";
import { rulesCardText } from "#evals/structuring/cards/rules";
import { cardRow, renderCardScore, scoreCards } from "#evals/structuring/cards/score";

const WORST_SHOWN = 10;

export interface ReportCardsOptions {
  readonly options: CardTaskRunOptions;
  readonly system: string;
  readonly rows: ReadonlyArray<CardRow>;
  readonly identity: Readonly<Record<string, unknown>>;
}

const byTokenF1 = Order.mapInput(Order.number, ({ tokenF1 }: CardRow) => tokenF1);

export const reportCards = Effect.fn("evals.structuring.cards.report")(function* ({
  options,
  system,
  rows,
  identity,
}: ReportCardsOptions) {
  const score = scoreCards(rows);
  const name = yield* timestampedName(`cards-${system}`);
  const directory = Option.getOrElse(options.out, () => `${suiteDirectory("cards")}/${name}`);
  const artifact = yield* writeRunArtifact({
    directory,
    artifact: {
      mode: "structuring-cards-run",
      identity: {
        system,
        corpus: CORPUS_VERSION,
        contract: STRUCTURING_CONTRACT_VERSION,
        ...identity,
      },
      score,
      rows,
    },
  });
  const worst = Array.take(Array.sort(rows, byTokenF1), WORST_SHOWN);

  yield* Console.log(
    Array.join(
      [
        renderCardScore(`structuring cards run (${system}, corpus ${CORPUS_VERSION})`, score),
        `lowest token F1 (first ${worst.length}):`,
        ...Array.map(
          worst,
          ({ id, field, gold, predicted, tokenF1 }) =>
            `  ${id} ${field} ${tokenF1.toFixed(2)}: "${predicted}" vs gold "${gold}"`,
        ),
        `artifact ${artifact}`,
      ],
      "\n",
    ),
  );

  return score;
});

export const runCardsRules = (options: CardTaskRunOptions) =>
  reportCards({
    options,
    system: "rules",
    rows: Array.map(cardItems(), (item) =>
      cardRow({ item, predicted: rulesCardText(item), judgement: Option.none() }),
    ),
    identity: { title: "first message, cut at a word", line: "latest message, cut at a word" },
  });
