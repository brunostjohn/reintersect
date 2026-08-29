import { Schema } from "effect";

export const ReintersectSearchKind = Schema.Literal(
  "circle",
  "conversation",
  "decision",
  "person",
  "reply",
);
export type ReintersectSearchKind = Schema.Schema.Type<typeof ReintersectSearchKind>;

export class InvalidReintersectSearchCursorError extends Schema.TaggedError<InvalidReintersectSearchCursorError>()(
  "InvalidReintersectSearchCursorError",
  {
    cursor: Schema.String,
    message: Schema.String,
  },
) {}

export interface ReintersectSearchInput {
  readonly circleIds?: ReadonlyArray<string>;
  readonly cursor?: string;
  readonly kinds?: ReadonlyArray<ReintersectSearchKind>;
  readonly limit?: number;
  readonly query: string;
}

export interface ReintersectSearchSubject {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

export interface ReintersectSearchCircleContext {
  readonly emoji: string;
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface ReintersectCircleSearchResult {
  readonly kind: "circle";
  readonly description: string | null;
  readonly emoji: string;
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly url: string;
}

export interface ReintersectConversationSearchResult {
  readonly kind: "conversation";
  readonly authorName: string;
  readonly circle: ReintersectSearchCircleContext;
  readonly createdAt: Date;
  readonly excerpt: string;
  readonly id: string;
  readonly title: string;
  readonly url: string;
}

export interface ReintersectDecisionSearchResult {
  readonly kind: "decision";
  readonly circle: ReintersectSearchCircleContext;
  readonly conversationId: string;
  readonly decidedAt: Date;
  readonly excerpt: string;
  readonly id: string;
  readonly title: string;
  readonly url: string;
}

export interface ReintersectPersonSearchResult {
  readonly kind: "person";
  readonly id: string;
  readonly name: string;
  readonly subtitle: string | null;
  readonly url: string;
}

export interface ReintersectReplySearchResult {
  readonly kind: "reply";
  readonly authorName: string;
  readonly circle: ReintersectSearchCircleContext;
  readonly conversationId: string;
  readonly conversationTitle: string;
  readonly createdAt: Date;
  readonly excerpt: string;
  readonly id: string;
  readonly url: string;
}

export type ReintersectSearchResult =
  | ReintersectCircleSearchResult
  | ReintersectConversationSearchResult
  | ReintersectDecisionSearchResult
  | ReintersectPersonSearchResult
  | ReintersectReplySearchResult;

export interface ReintersectSearchPage {
  readonly hasMore: boolean;
  readonly nextCursor?: string;
  readonly results: ReadonlyArray<ReintersectSearchResult>;
}

export interface SearchReintersectOptions {
  readonly input: ReintersectSearchInput;
  readonly subject: ReintersectSearchSubject;
}
