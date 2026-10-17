import type { MyCirclesResult } from "@reintersect/zero";
import type { CircleSectionKey } from "./circleRanking";
import type { CircleSignal } from "./circleSignals";
import type { CircleRowLine } from "./circlesAllRows";

export type CirclesAllMembership = MyCirclesResult[number];

export type CirclesAllSignal = CircleSignal<CirclesAllMembership>;

export interface CircleEntry<S extends CircleSignal = CirclesAllSignal> {
  readonly signal: S;
  readonly line: CircleRowLine;
}

export interface QuietToggle {
  readonly expanded: boolean;
  readonly count: number;
}

export type CirclesAllItem<S extends CircleSignal = CirclesAllSignal> =
  | {
      readonly kind: "header";
      readonly key: string;
      readonly section: CircleSectionKey;
      readonly count: string | null;
      readonly quiet: QuietToggle | null;
    }
  | {
      readonly kind: "circle";
      readonly key: string;
      readonly section: CircleSectionKey;
      readonly entry: CircleEntry<S>;
    }
  | { readonly kind: "discoverFailed"; readonly key: string }
  | { readonly kind: "discoverMore"; readonly key: string };
