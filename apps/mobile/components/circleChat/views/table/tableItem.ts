import type { ConversationCard } from "@/components/chat/model/cardTypes";
import type { CardContext, CardSummarySource } from "@/components/chat/model/rowSources";
import { Option, pipe } from "effect";
import { conversationCard } from "@/components/chat/model/cardRows";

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

export const tableItem = (row: TableSource, context: CardContext): TableItem => ({
  card: conversationCard(row, context),
  hasDecision: row.post?.currentDecisionId != null,
  decisionTitle: pipe(
    Option.fromNullable(row.post?.currentDecision?.titleText),
    Option.map((title) => title.trim()),
    Option.filter((title) => title.length > 0),
    Option.getOrNull,
  ),
});
