import type { StoryGate, StoryGuidanceKind } from "@reintersect/effect/schema";
import type { StoryGuidanceRow } from "@reintersect/zero";

export type StoryGuidanceLine = Pick<
  StoryGuidanceRow,
  "id" | "gateKey" | "kind" | "text" | "authorKind" | "authorMemberId" | "editedByMemberId"
>;

export interface StoryGuidanceGroup<Line extends StoryGuidanceLine = StoryGuidanceLine> {
  readonly key: string;
  readonly gate: StoryGate | null;
  readonly lines: ReadonlyArray<Line>;
  readonly chars: number;
}

export interface StoryGuidanceUser {
  readonly name?: string | null;
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly image?: string | null;
  readonly imageTransformedAt?: number | null;
}

export interface StoryGuidancePerson {
  readonly id: string;
  readonly user?: StoryGuidanceUser | null;
}

export interface StoryGuidanceNewLine {
  readonly kind: StoryGuidanceKind;
  readonly text: string;
}

export interface StoryGuidanceDraft extends StoryGuidanceNewLine {
  readonly key: string;
  readonly refused: boolean;
}
