import type { CardEdge, CardSection, CardSectionItem, CardSectionItemsOptions } from "./types";
import { Array } from "effect";

export const cardEdge = (index: number, count: number): CardEdge => {
  if (count <= 1) return "only";
  if (index === 0) return "first";
  if (index === count - 1) return "last";

  return "middle";
};

export const startsCard = (edge: CardEdge) => edge === "only" || edge === "first";

export const endsCard = (edge: CardEdge) => edge === "only" || edge === "last";

export const cardRows = <R>(rows: ReadonlyArray<R>) =>
  Array.map(rows, (row, index) => ({ row, edge: cardEdge(index, rows.length) }));

export const cardSectionItems = <R>({
  sections,
  rowKey,
}: CardSectionItemsOptions<R>): ReadonlyArray<CardSectionItem<R>> =>
  Array.flatMap(
    Array.filter(sections, (section) => section.rows.length > 0),
    (section: CardSection<R>, index): ReadonlyArray<CardSectionItem<R>> => {
      const first = index === 0;
      const lead: CardSectionItem<R> =
        section.header === undefined
          ? { kind: "gap", key: `${section.key}:gap`, first }
          : { kind: "header", key: `${section.key}:header`, title: section.header, first };
      const rows = Array.map(
        cardRows(section.rows),
        ({ row, edge }): CardSectionItem<R> => ({
          kind: "row",
          key: `${section.key}:${rowKey(row)}`,
          row,
          edge,
        }),
      );
      const footer: ReadonlyArray<CardSectionItem<R>> =
        section.footer === undefined
          ? []
          : [{ kind: "footer", key: `${section.key}:footer`, text: section.footer }];

      return [lead, ...rows, ...footer];
    },
  );
