import type { Passport, PassportAvatar } from "@reintersect/effect/types/passport";

export type PassportNodeType = Passport["nodes"][number]["type"];

export type PassportBand = Passport["nodes"][number]["band"];

export type StoryMode = "story" | "cover" | "map";

export type PassportTheme = "light" | "dark";

export type PassportVariant = "app" | "public";

export interface PassportCount {
  readonly count: number;
  readonly total: number;
}

export type PassportCountLine = (count: PassportCount) => string;

export interface PassportVoice {
  readonly close: string;
  readonly storyLabel: string;
  readonly mapLabel: string;
  readonly posterLabel: (date: string) => string;
  readonly timelapseTitle: string;
  readonly peopleTitle: string;
  readonly territoryTitle: string;
  readonly territoryNumeral: string;
  readonly decisionsShaped: string;
  readonly decisionsOwned: string;
  readonly decisionsKept: string;
  readonly countLine: PassportCountLine;
}

export type PassportStorySource = "menu" | "import" | "settings" | "direct";

export type PassportStorySegment = "time_lapse" | "people" | "territory" | "decisions";

export type PassportGraphSize = "under_100" | "under_500" | "under_2000" | "over_2000";

export interface PassportAnalyticsEvents {
  passport_story_started: {
    source: PassportStorySource;
    chapter_count: number;
    graph_size: PassportGraphSize;
  };
  passport_story_completed: {
    ended_by: "finished" | "skipped";
    last_segment: PassportStorySegment;
    duration_ms: number;
  };
  passport_map_focused: {
    node_type: PassportNodeType;
    band: PassportBand;
    via: "pointer" | "keyboard" | "card";
    focus_ordinal: number;
  };
}

export type PassportCaptureArgs = {
  [E in keyof PassportAnalyticsEvents]: [event: E, properties: PassportAnalyticsEvents[E]];
}[keyof PassportAnalyticsEvents];

export type PassportCapture = (...args: PassportCaptureArgs) => void;

export interface SceneAvatar {
  readonly url: string;
  readonly srcset: string | undefined;
}

export type SceneAvatarResolver = (avatar: PassportAvatar | null) => SceneAvatar | null;

export interface SceneBearer {
  readonly memberId: string;
  readonly name: string;
  readonly firstName: string;
  readonly avatar: SceneAvatar | null;
  readonly joinedAtMs: number;
  readonly workspaceName: string;
  readonly workspaceLogo: SceneAvatar | null;
}

export interface SceneReadout {
  readonly circles: number;
  readonly people: number;
  readonly things: number;
}

export interface SceneReadoutTimes {
  readonly circles: Float64Array;
  readonly people: Float64Array;
  readonly things: Float64Array;
}

export interface SceneTerritory {
  readonly id: number;
  readonly name: string;
}

export interface SceneEdges {
  readonly count: number;
  readonly source: Uint32Array;
  readonly target: Uint32Array;
  readonly relation: readonly string[];
  readonly firstSeenMs: Float64Array;
}

export interface SceneClusters {
  readonly parent: Int32Array;
  readonly gap: Float32Array;
}

export interface SceneAdjacency {
  readonly offsets: Uint32Array;
  readonly neighbours: Uint32Array;
  readonly edgeOf: Uint32Array;
}

export interface ScenePerson {
  readonly memberId: string;
  readonly node: number | null;
  readonly name: string;
  readonly avatar: SceneAvatar | null;
  readonly score: number;
  readonly sharedConversations: number;
  readonly sharedDecisions: number;
  readonly sharedCalls: number;
  readonly directMessages: number;
}

export interface ScenePeopleChapter {
  readonly people: readonly ScenePerson[];
}

export interface SceneTerritoryChapter {
  readonly ids: readonly number[];
}

export interface SceneDecisionSeries {
  readonly shaped: Float32Array;
  readonly owned: Float32Array;
  readonly kept: Float32Array;
}

export interface SceneDecisionsChapter {
  readonly shaped: number;
  readonly owned: number;
  readonly kept: number;
  readonly weekly: SceneDecisionSeries;
}

export interface SceneChapters {
  readonly people: ScenePeopleChapter | null;
  readonly territory: SceneTerritoryChapter | null;
  readonly decisions: SceneDecisionsChapter | null;
}

export interface SceneWorldTerritory {
  readonly id: number;
  readonly start: number;
  readonly end: number;
  readonly mid: number;
  readonly mine: number;
  readonly total: number;
}

export interface SceneWorld {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly day: Float32Array;
  readonly mine: Uint32Array;
  readonly others: Uint32Array;
  readonly priority: Uint32Array;
  readonly landAtMs: Float32Array;
  readonly territories: readonly SceneWorldTerritory[];
  readonly maxMine: number;
}

export interface PassportScene {
  readonly bearer: SceneBearer;
  readonly startMs: number;
  readonly endMs: number;
  readonly readout: SceneReadout;
  readonly readoutTimes: SceneReadoutTimes;
  readonly count: number;
  readonly selfIndex: number;
  readonly names: readonly string[];
  readonly type: Uint8Array;
  readonly band: Uint8Array;
  readonly salience: Float32Array;
  readonly territory: Uint16Array;
  readonly firstSeenMs: Float64Array;
  readonly adjacency: SceneAdjacency;
  readonly edges: SceneEdges;
  readonly territories: readonly SceneTerritory[];
  readonly weeks: Float64Array;
  readonly chapters: SceneChapters;
  readonly world: SceneWorld;
}
