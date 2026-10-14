import type { ActResult, ChatMessage, ConversationCard } from "#contract/index";
import type {
  CARD_FEATURES,
  IN_BATCH_FEATURES,
  NEW_FEATURES,
  SMALLTALK_FEATURES,
} from "./featureNames.ts";

export interface SimilarityModel {
  readonly card: (message: ChatMessage, card: ConversationCard) => number;
  readonly lexical: (message: ChatMessage, card: ConversationCard) => number;
  readonly last: (message: ChatMessage, card: ConversationCard) => number;
  readonly message: (message: ChatMessage, other: ChatMessage) => number;
}

export type CardFeature = (typeof CARD_FEATURES)[number];
export type InBatchFeature = (typeof IN_BATCH_FEATURES)[number];
export type NewFeature = (typeof NEW_FEATURES)[number];
export type SmalltalkFeature = (typeof SMALLTALK_FEATURES)[number];

export type FeatureVector<K extends string> = Readonly<Record<K, number>>;

export interface CardCandidate {
  readonly _tag: "Card";
  readonly key: string;
  readonly features: FeatureVector<CardFeature>;
}

export interface InBatchCandidate {
  readonly _tag: "InBatch";
  readonly key: string;
  readonly position: number;
  readonly features: FeatureVector<InBatchFeature>;
}

export interface NewCandidate {
  readonly _tag: "New";
  readonly key: string;
  readonly features: FeatureVector<NewFeature>;
}

export interface SmalltalkCandidate {
  readonly _tag: "Smalltalk";
  readonly key: string;
  readonly features: FeatureVector<SmalltalkFeature>;
}

export type Candidate = CardCandidate | InBatchCandidate | NewCandidate | SmalltalkCandidate;

export interface ScoredCandidate {
  readonly candidate: string;
  readonly kind: Candidate["_tag"];
  readonly score: number;
  readonly features: Readonly<Record<string, number>>;
}

export interface ScoredTarget {
  readonly messageId: string;
  readonly acts: ActResult;
  readonly candidates: ReadonlyArray<ScoredCandidate>;
}

export interface ScorerWeights {
  readonly card: FeatureVector<CardFeature | "bias">;
  readonly inBatch: FeatureVector<InBatchFeature | "bias">;
  readonly new: FeatureVector<NewFeature | "bias">;
  readonly smalltalk: FeatureVector<SmalltalkFeature | "bias">;
}

export interface ScorerThresholds {
  readonly accept: number;
  readonly margin: number;
  readonly provisional: number;
}

export type ScoreDecision = "accept" | "provisional" | "escalate";
