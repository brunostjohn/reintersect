import type { PassportAvatar } from "@reintersect/effect/types/passport";
import type { PassportBand, PassportNodeType } from "#types.ts";

export interface PassportFixtureChapters {
  readonly people: boolean;
  readonly territory: boolean;
  readonly decisions: boolean;
}

export interface PassportFixtureOptions {
  readonly seed: number;
  readonly nodes: number;
  readonly edges: number;
  readonly people: number;
  readonly territories: number;
  readonly weeks: number;
  readonly circles: number;
  readonly photos: boolean;
  readonly longNames: boolean;
  readonly chapters: PassportFixtureChapters;
}

export interface FixtureRandom {
  readonly next: () => number;
  readonly int: (max: number) => number;
  readonly chance: (probability: number) => boolean;
  readonly pick: <A>(items: ReadonlyArray<A>) => A;
  readonly pickWeighted: <A>(entries: ReadonlyArray<readonly [A, number]>) => A;
}

export interface FixtureTimeline {
  readonly importStartAt: number;
  readonly joinedAt: number;
  readonly endAt: number;
}

export interface FixtureNodeDraft {
  readonly id: string;
  readonly name: string;
  readonly type: PassportNodeType;
  readonly band: Exclude<PassportBand, "self">;
  readonly slot: number;
  readonly salience: number;
  readonly firstSeenAt: number;
  readonly memberId: string | null;
  readonly avatar: PassportAvatar | null;
  readonly depth: number;
  readonly order: number;
}
