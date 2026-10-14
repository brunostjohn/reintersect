import type { Array, Option } from "effect";
import type { ImportedCircleKind } from "#channelKind/types";

export type CircleMatchSource = "connected" | "previousImport" | "name" | "similar";

export type PassedOverReason = "postsOnly" | "wouldWiden";

export interface MatchCircle {
  readonly teamId: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly kind: ImportedCircleKind;
  readonly visibility: "public" | "private";
  readonly memberIds: ReadonlyArray<string>;
  readonly connectedChannelIds: ReadonlyArray<string>;
  readonly previousImportChannelIds: ReadonlyArray<string>;
  readonly createdAtMs: number;
}

export interface MatchChannel {
  readonly sourceChannelId: string;
  readonly name: string;
  readonly purpose: string;
  readonly isPrivate: boolean;
  readonly memberIds: ReadonlyArray<string>;
}

export interface MatchGroup {
  readonly key: string;
  readonly name: string;
  readonly kind: ImportedCircleKind;
  readonly channels: Array.NonEmptyReadonlyArray<MatchChannel>;
}

export interface CircleMatch {
  readonly teamId: string;
  readonly source: CircleMatchSource;
  readonly nameScore: number;
  readonly sharedMembers: number;
  readonly memberOverlap: number | null;
}

export interface PassedOverCircle {
  readonly teamId: string;
  readonly reason: PassedOverReason;
}

export interface PlannedMatchGroup {
  readonly originKeys: Array.NonEmptyReadonlyArray<string>;
  readonly split: boolean;
  readonly kind: ImportedCircleKind;
  readonly channelIds: Array.NonEmptyReadonlyArray<string>;
  readonly match: Option.Option<CircleMatch>;
  readonly passedOver: Option.Option<PassedOverCircle>;
}
