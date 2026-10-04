import type { ConnectPeerKind } from "@reintersect/effect/schema/connectView";
import type { RecapCardDot, RecapCardFace } from "./types";

export type ConnectOgState =
  | "linkInvalid"
  | "conversationMissing"
  | "callMissing"
  | "inviteExpired"
  | "inviteConsumed"
  | "inviteRevoked"
  | "inviteUnknown";

export type ConnectCardImages = ReadonlyMap<string, string>;

export type ConnectCardGlyph = Extract<ConnectPeerKind, "slack">;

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

export interface ConnectCardChip {
  readonly label: string;
  readonly glyph: ConnectCardGlyph | null;
}

export interface ConnectCardAuthor {
  readonly face: RecapCardFace;
  readonly name: string;
  readonly chip: ConnectCardChip | null;
}

export interface ConnectCardFact {
  readonly text: string;
  readonly accent: boolean;
}

export type ConnectCardTitleSize = "display" | "headline" | "quote";

export interface ConnectCard {
  readonly header: ConnectCardHeader;
  readonly context: string | null;
  readonly title: string;
  readonly titleSize: ConnectCardTitleSize;
  readonly author: ConnectCardAuthor | null;
  readonly body: string | null;
  readonly facts: readonly ConnectCardFact[];
  readonly dots: readonly RecapCardDot[];
}
