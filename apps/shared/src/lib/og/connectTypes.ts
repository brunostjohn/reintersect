import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
import type { RecapCardDot } from "./types";

export type ConnectOgState =
  | "linkInvalid"
  | "conversationMissing"
  | "callMissing"
  | "inviteExpired"
  | "inviteConsumed"
  | "inviteRevoked"
  | "inviteUnknown";

export type ConnectCardImages = ReadonlyMap<string, string>;

export type ConnectCardGlyph = ConnectChatProvider;

export interface ConnectCardTile {
  readonly key: string;
  readonly logo: string | null;
  readonly initial: string;
  readonly color: string;
  readonly badge: ConnectCardGlyph | null;
}

export interface ConnectCardHeader {
  readonly tiles: readonly ConnectCardTile[];
  readonly label: string | null;
}

export interface ConnectCardFact {
  readonly text: string;
  readonly accent: boolean;
}

export interface ConnectCard {
  readonly header: ConnectCardHeader;
  readonly title: string;
  readonly body: string | null;
  readonly facts: readonly ConnectCardFact[];
  readonly dots: readonly RecapCardDot[];
}
