import type { StoryComposeState, StoryPhase } from "@reintersect/effect/schema";
import type { StoryPageRow } from "@reintersect/zero";
import type { Option } from "effect";
import type { CardRead } from "$lib/components/circleChat/chat/streamCards.svelte";

export type StoryChipRow = Pick<
  StoryPageRow,
  | "id"
  | "phase"
  | "phaseSource"
  | "waitingOnMemberIds"
  | "waitingOnPersonIds"
  | "waitingOnProbablePersonIds"
  | "waitingOnLabel"
>;

export type StoryReadRow = StoryChipRow & Pick<StoryPageRow, "participantMemberIds">;

export interface StoryOutsidePerson {
  readonly personId: string;
  readonly name: string;
  readonly probable: boolean;
}

export interface StoryChipView {
  readonly phase: StoryPhase;
  readonly waitingOnMemberIds: ReadonlyArray<string>;
  readonly waitingOnLabel: string | null;
  readonly personSet: boolean;
  readonly personId: Option.Option<string>;
  readonly firstName: Option.Option<string>;
  readonly outside: ReadonlyArray<StoryOutsidePerson>;
}

export interface StoryFaceUser {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly name?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
}

export interface StoryPersonLabel {
  readonly name: string;
  readonly user: StoryFaceUser | null;
}

export type StoryPersonRead = CardRead<unknown, StoryPersonLabel>;

export interface StoryOutsideLabel {
  readonly name: string;
}

export type StoryOutsideRead = CardRead<unknown, StoryOutsideLabel>;

export interface StoryRowMemberFace {
  readonly kind: "member";
  readonly memberId: string;
  readonly user: StoryFaceUser | undefined;
}

export interface StoryRowOutsideFace {
  readonly kind: "outside";
  readonly personId: string;
  readonly name: string;
}

export type StoryRowFace = StoryRowMemberFace | StoryRowOutsideFace;

export interface StoryRowFacesView {
  readonly shown: ReadonlyArray<StoryRowFace>;
  readonly count: number;
}

export interface StoryMenuRow {
  readonly storyId: string;
  readonly compose: StoryComposeState | null;
}
