import type {
  PassportStorySegment,
  SceneDecisionsChapter,
  ScenePeopleChapter,
  SceneTerritory,
  SceneTerritoryChapter,
  StoryMode,
} from "#types.ts";

export type StorySegmentKind = PassportStorySegment;

export type StoryEndedBy = "finished" | "skipped";

export interface TimelapseSegment {
  readonly kind: "time_lapse";
  readonly durationMs: number;
}

export interface PeopleSegment {
  readonly kind: "people";
  readonly durationMs: number;
  readonly chapter: ScenePeopleChapter;
}

export interface TerritorySegment {
  readonly kind: "territory";
  readonly durationMs: number;
  readonly chapter: SceneTerritoryChapter;
  readonly territories: readonly SceneTerritory[];
}

export interface DecisionsSegment {
  readonly kind: "decisions";
  readonly durationMs: number;
  readonly chapter: SceneDecisionsChapter;
}

export type StorySegment = TimelapseSegment | PeopleSegment | TerritorySegment | DecisionsSegment;

export interface StoryState {
  readonly index: number;
  readonly elapsedMs: number;
  readonly playedMs: number;
  readonly paused: boolean;
  readonly held: boolean;
  readonly hidden: boolean;
  readonly mode: StoryMode;
  readonly started: boolean;
  readonly completed: boolean;
}

export interface StoryClock {
  readonly now: () => number;
  readonly frame: (callback: () => void) => () => void;
  readonly delay: (callback: () => void, ms: number) => () => void;
}
