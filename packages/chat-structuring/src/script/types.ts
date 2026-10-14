import type { Array, HashSet } from "effect";
import type { ScriptMessage } from "./events.ts";
import type { ScriptConversation } from "./schema.ts";

export interface Prng {
  readonly float: () => number;
  readonly int: (min: number, max: number) => number;
  readonly chance: (probability: number) => boolean;
  readonly pick: <A>(items: Array.NonEmptyReadonlyArray<A>) => A;
  readonly shuffle: <A>(items: ReadonlyArray<A>) => ReadonlyArray<A>;
  readonly shuffleNonEmpty: <A>(
    items: Array.NonEmptyReadonlyArray<A>,
  ) => Array.NonEmptyReadonlyArray<A>;
  readonly sample: <A>(items: ReadonlyArray<A>, count: number) => ReadonlyArray<A>;
  readonly subset: <A>(items: ReadonlyArray<A>, share: number) => ReadonlyArray<A>;
  readonly weighted: <A>(items: Array.NonEmptyReadonlyArray<A>, weight: (item: A) => number) => A;
}

export interface LognormalGapModel {
  readonly kind: "lognormal";
  readonly medianMs: number;
  readonly sigma: number;
  readonly minMs: number;
  readonly maxMs: number;
}

export interface EmpiricalGapModel {
  readonly kind: "empirical";
  readonly samplesMs: Array.NonEmptyReadonlyArray<number>;
}

export type GapModel = LognormalGapModel | EmpiricalGapModel;

export interface ScriptIndex {
  readonly people: HashSet.HashSet<string>;
  readonly circles: HashSet.HashSet<string>;
  readonly conversations: ReadonlyMap<string, ScriptConversation>;
  readonly messages: ReadonlyMap<string, readonly [ScriptMessage, number]>;
}
