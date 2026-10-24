import type { CircleAgentWatchVerdict } from "@reintersect/database/generatedClient";
import type { Option } from "effect";
import { Schema } from "effect";

export const CircleAgentWatchFirePayload = Schema.Struct({
  watchId: Schema.String,
  hitIds: Schema.Array(Schema.String),
});

export type CircleAgentWatchFirePayload = typeof CircleAgentWatchFirePayload.Type;

export interface WatchSubject {
  readonly topic: string;
  readonly description: string;
  readonly terms: ReadonlyArray<string>;
}

export interface SweptWatch extends WatchSubject {
  readonly id: string;
  readonly teamId: string;
  readonly createdAt: Date;
}

export interface WatchWindow {
  readonly from: number;
  readonly to: number;
}

export interface WatchSearchPlan {
  readonly watch: SweptWatch;
  readonly circleIds: ReadonlyArray<string>;
  readonly window: WatchWindow;
}

export interface WatchSearchDocument {
  readonly id: string;
  readonly teamId: string;
  readonly postId?: string | null;
  readonly conversationId?: string | null;
}

export interface WatchSearchHit {
  readonly postId: string;
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly score: number;
}

export interface WatchCandidate {
  readonly watchId: string;
  readonly postId: string;
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly searchScore: number;
}

export interface WatchJudgement {
  readonly verdict: CircleAgentWatchVerdict;
  readonly jevScore: Option.Option<number>;
}

export interface WatchConversation {
  readonly title: string;
  readonly messages: ReadonlyArray<string>;
}
