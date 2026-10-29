import type { PublicChatTurnSchema, PublicLinkEncoded } from "@reintersect/effect/types/publicLink";
import type { PublicChatPhase } from "$lib/publicLinks/conversation/statusText";
import type { ConnectCardImages, ConnectCardTile } from "./connectTypes";
import type { OgTextMeasure, RecapCardFace } from "./types";

export type PublicLinkOfKind<Kind extends PublicLinkEncoded["kind"]> = Extract<
  PublicLinkEncoded,
  { readonly kind: Kind }
>;

export type PublicChatTurnWire = typeof PublicChatTurnSchema.Encoded;

export type PublicChatPromptWire = Extract<PublicChatTurnWire, { readonly _tag: "user" }>;

export interface PublicLinkOgInputs {
  readonly images: ConnectCardImages;
  readonly emojiAccent: string | null;
  readonly measure: OgTextMeasure;
}

export interface PublicLinkOgHeader {
  readonly tile: ConnectCardTile;
  readonly label: string;
}

export interface PublicLinkOgCircle {
  readonly name: string;
  readonly emoji: string | null;
  readonly accent: string | null;
}

export interface PublicLinkOgTitle {
  readonly text: string;
  readonly size: number;
  readonly tracking: number;
  readonly width: number;
  readonly lines: number;
}

export interface PublicLinkOgPeople {
  readonly faces: readonly RecapCardFace[];
  readonly label: string | null;
}

export interface PublicLinkOgPostCard {
  readonly kind: "post";
  readonly header: PublicLinkOgHeader;
  readonly circle: PublicLinkOgCircle | null;
  readonly title: PublicLinkOgTitle;
  readonly people: PublicLinkOgPeople;
}

export interface PublicLinkOgDecisionCard {
  readonly kind: "decision";
  readonly header: PublicLinkOgHeader;
  readonly stamp: string;
  readonly title: PublicLinkOgTitle;
  readonly summary: string | null;
  readonly people: PublicLinkOgPeople;
}

export interface PublicLinkOgAgent {
  readonly seed: string;
  readonly label: string;
  readonly accent: string;
}

export interface PublicLinkOgChatCard {
  readonly kind: "agentChat";
  readonly header: PublicLinkOgHeader;
  readonly prompt: string;
  readonly agent: PublicLinkOgAgent;
  readonly steps: string | null;
  readonly people: PublicLinkOgPeople;
}

export interface PublicLinkOgCount {
  readonly key: string;
  readonly value: string;
  readonly label: string;
}

export interface PublicLinkOgPassportCard {
  readonly kind: "passport";
  readonly header: PublicLinkOgHeader;
  readonly stamp: string;
  readonly title: PublicLinkOgTitle;
  readonly counts: readonly PublicLinkOgCount[];
  readonly map: string;
  readonly people: PublicLinkOgPeople;
}

export interface PublicLinkOgStatus {
  readonly phase: PublicChatPhase;
  readonly label: string;
  readonly tone: string;
}

export interface PublicLinkOgMessageCard {
  readonly kind: "chatMessage";
  readonly header: PublicLinkOgHeader;
  readonly text: PublicLinkOgTitle;
  readonly context: string | null;
  readonly people: PublicLinkOgPeople;
}

export interface PublicLinkOgConversationCard {
  readonly kind: "chatConversation";
  readonly header: PublicLinkOgHeader;
  readonly status: PublicLinkOgStatus | null;
  readonly title: PublicLinkOgTitle;
  readonly stands: string | null;
  readonly people: PublicLinkOgPeople;
}

export interface PublicLinkOgOutcomeLine {
  readonly agreed: boolean;
  readonly label: string;
  readonly text: string;
}

export interface PublicLinkOgOutcomeCard {
  readonly kind: "chatOutcome";
  readonly header: PublicLinkOgHeader;
  readonly status: PublicLinkOgStatus | null;
  readonly title: PublicLinkOgTitle;
  readonly line: PublicLinkOgOutcomeLine | null;
  readonly people: PublicLinkOgPeople;
}

export interface PublicLinkOgStoryCard {
  readonly kind: "story";
  readonly header: PublicLinkOgHeader;
  readonly stamp: string;
  readonly emoji: string | null;
  readonly title: PublicLinkOgTitle;
  readonly stands: string | null;
  readonly status: PublicLinkOgStatus;
  readonly people: PublicLinkOgPeople;
}

export type PublicLinkOgCard =
  | PublicLinkOgPostCard
  | PublicLinkOgDecisionCard
  | PublicLinkOgChatCard
  | PublicLinkOgPassportCard
  | PublicLinkOgMessageCard
  | PublicLinkOgConversationCard
  | PublicLinkOgOutcomeCard
  | PublicLinkOgStoryCard;

export interface PublicLinkOgPerson {
  readonly id: string;
  readonly name: string;
  readonly avatarUrl: string | null;
}
