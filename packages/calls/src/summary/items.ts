import type { CallSummaryItem } from "#schema/summary";
import { Match, Option } from "effect";
import { CALL_SUMMARY_REINTERSECT_OWNER } from "#schema/summary";

export const callSummaryHandleSide = (handle: string | null) => {
  if (handle === null) return null;

  return handle.startsWith("g") ? "them" : "us";
};

export interface CallSummaryOwnerNameOptions {
  readonly owner: string | null;
  readonly nameOf: (handle: string) => Option.Option<string>;
  readonly reintersect: string;
}

export const callSummaryOwnerName = ({ owner, nameOf, reintersect }: CallSummaryOwnerNameOptions) =>
  Option.flatMap(Option.fromNullable(owner), (handle) =>
    handle === CALL_SUMMARY_REINTERSECT_OWNER ? Option.some(reintersect) : nameOf(handle),
  );

export const callSummaryItemText = (item: CallSummaryItem) =>
  item._tag === "figure" ? `${item.label}: ${item.value}` : item.text;

export const callSummaryItemCredit = (item: CallSummaryItem) =>
  Match.valueTags(item, {
    point: () => null,
    agreement: () => null,
    question: ({ askedBy, answer }) => (answer === null ? askedBy : answer.by),
    figure: ({ statedBy }) => statedBy,
    claim: ({ statedBy }) => statedBy,
    concern: ({ raisedBy }) => raisedBy,
    idea: ({ by }) => by,
    lesson: () => null,
    update: ({ owner }) => owner,
    quote: ({ by }) => by,
  });
