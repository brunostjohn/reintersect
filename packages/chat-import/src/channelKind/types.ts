import type { ChatImportChannelKind } from "#types";

export type ImportedCircleKind = "chat" | "posts";

export type ChannelKindSource = "provider" | "metadata" | "shape" | "name" | "model" | "fallback";

export interface ShapeMessage {
  readonly authorId: string;
  readonly atMs: number;
  readonly isReply: boolean;
  readonly chars: number;
}

export interface ChannelShape {
  readonly sampledMessages: number;
  readonly topLevelMessages: number;
  readonly topLevelAuthors: number;
  readonly topAuthorsShare: number;
  readonly people: number;
  readonly replyOnlyPeople: number;
  readonly exchangeShare: number;
  readonly medianTopLevelChars: number;
  readonly threadReplies: number;
}

export interface ChannelKindEvidence {
  readonly postingRestricted: boolean | null;
  readonly shape: ChannelShape | null;
}

export interface ChannelKindInput extends ChannelKindEvidence {
  readonly name: string;
  readonly providerKind: ChatImportChannelKind;
  readonly memberCount: number | null;
}

export interface ChannelKindDecided {
  readonly _tag: "Decided";
  readonly kind: ImportedCircleKind;
  readonly source: ChannelKindSource;
}

export interface ChannelKindUndecided {
  readonly _tag: "Undecided";
  readonly nameHint: boolean;
}

export type ChannelKindVerdict = ChannelKindDecided | ChannelKindUndecided;

export interface ChannelKindQuestion {
  readonly handle: string;
  readonly name: string;
  readonly purpose: string;
  readonly memberCount: number | null;
  readonly nameHint: boolean;
  readonly shape: ChannelShape | null;
}
