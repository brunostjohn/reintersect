import type { CardSummarySource, RowContext } from "$lib/components/circleChat/rowSources";
import type { ConversationCard } from "$lib/components/circleChat/types";
import { Option, pipe } from "effect";
import { conversationCard } from "$lib/components/circleChat/cardRows";

type SummaryPost = NonNullable<CardSummarySource["post"]>;

export interface TableDecisionSource {
  readonly id: string;
  readonly titleText: string;
}

export interface TableSource extends CardSummarySource {
  readonly post?:
    | (SummaryPost & { readonly currentDecision?: TableDecisionSource | null | undefined })
    | undefined;
}

export interface TableItem {
  readonly card: ConversationCard;
  readonly hasDecision: boolean;
  readonly decisionTitle: string | null;
}

export const tableItem = (row: TableSource, context: RowContext): TableItem => ({
  card: conversationCard(row, context),
  hasDecision: row.post?.currentDecisionId != null,
  decisionTitle: pipe(
    Option.fromNullable(row.post?.currentDecision?.titleText),
    Option.map((title) => title.trim()),
    Option.filter((title) => title.length > 0),
    Option.getOrNull,
  ),
});
