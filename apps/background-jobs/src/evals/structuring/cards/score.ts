import type { CardField, CardItem } from "#evals/structuring/cards/items";
import { cardLineViolations, cardTitleViolations } from "@reintersect/chat-structuring/contract";
import { ratio } from "@reintersect/chat-structuring/metrics";
import { Array, type Option, Record } from "effect";
import { renderColumns } from "#evals/slack/grouping/columns";
import { tokenF1 } from "#evals/structuring/cards/lexical";

export interface CardJudgement {
  readonly sameMeaning: number;
  readonly specific: boolean;
}

export interface CardRow {
  readonly id: string;
  readonly field: CardField;
  readonly gold: string;
  readonly predicted: string;
  readonly tokenF1: number;
  readonly violations: ReadonlyArray<string>;
  readonly goldViolations: ReadonlyArray<string>;
  readonly judgement: Option.Option<CardJudgement>;
}

const violationsOf = (item: CardItem, text: string) =>
  item.field === "title" ? cardTitleViolations(text) : cardLineViolations(text, item.title);

export interface CardRowOptions {
  readonly item: CardItem;
  readonly predicted: string;
  readonly judgement: Option.Option<CardJudgement>;
}

export const cardRow = ({ item, predicted, judgement }: CardRowOptions): CardRow => ({
  id: item.id,
  field: item.field,
  gold: item.gold,
  predicted,
  tokenF1: tokenF1(predicted, item.gold),
  violations: violationsOf(item, predicted),
  goldViolations: violationsOf(item, item.gold),
  judgement,
});

const mean = (values: ReadonlyArray<number>) =>
  ratio(
    Array.reduce(values, 0, (sum, value) => sum + value),
    values.length,
  );

const fieldScore = (rows: ReadonlyArray<CardRow>) => {
  const judged = Array.getSomes(Array.map(rows, ({ judgement }) => judgement));

  return {
    items: rows.length,
    tokenF1: mean(Array.map(rows, (row) => row.tokenF1)),
    violationRate: ratio(
      Array.filter(rows, ({ violations }) => violations.length > 0).length,
      rows.length,
    ),
    goldViolationRate: ratio(
      Array.filter(rows, ({ goldViolations }) => goldViolations.length > 0).length,
      rows.length,
    ),
    judged: judged.length,
    sameMeaning: mean(Array.map(judged, ({ sameMeaning }) => sameMeaning)),
    specific: ratio(Array.filter(judged, ({ specific }) => specific).length, judged.length),
  };
};

export const scoreCards = (rows: ReadonlyArray<CardRow>) =>
  Record.map(
    Array.groupBy(rows, ({ field }) => field),
    fieldScore,
  );

export type CardScore = ReturnType<typeof scoreCards>;

const cell = (value: number) => value.toFixed(3);

export const renderCardScore = (title: string, score: CardScore) =>
  Array.join(
    [
      title,
      ...renderColumns([
        [
          "field",
          "items",
          "token F1",
          "violations",
          "gold violations",
          "judged",
          "same meaning (1-5)",
          "specific",
        ],
        ...Array.map(Record.toEntries(score), ([field, group]) => [
          field,
          String(group.items),
          cell(group.tokenF1),
          cell(group.violationRate),
          cell(group.goldViolationRate),
          String(group.judged),
          group.judged === 0 ? "-" : group.sameMeaning.toFixed(2),
          group.judged === 0 ? "-" : cell(group.specific),
        ]),
      ]),
    ],
    "\n",
  );
