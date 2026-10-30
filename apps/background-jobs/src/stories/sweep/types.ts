import type { Effect, Option } from "effect";
import type {
  LoadedStoryUnit,
  StoryUnitFeedCursor,
  StoryUnitKind,
  StoryUnitPage,
  StoryUnitPageOptions,
} from "#stories/units/types";
import { STORY_UNIT_VERSIONS } from "#stories/units/text";

export const STORY_SWEEP_FEEDS = [
  "conversation",
  "call",
  "dmWindow",
  "agentChat",
  "codingSession",
  "agentChatDeleted",
  "tombstone",
] as const satisfies ReadonlyArray<StoryUnitKind | "agentChatDeleted" | "tombstone">;

export type StorySweepFeed = (typeof STORY_SWEEP_FEEDS)[number];

export const STORY_SWEEP_FEED_VERSIONS = {
  ...STORY_UNIT_VERSIONS,
  agentChatDeleted: 1,
  tombstone: 1,
} as const satisfies Record<StorySweepFeed, number>;

export const STORY_REPAIR_CURSOR_FEED = "embeddingRepair";

export const STORY_BACKFILL_MARKER_FEED = "backfill";

export interface SweepFeedOptions<E, R> {
  readonly organizationId: string;
  readonly feed: StorySweepFeed;
  readonly after: Option.Option<StoryUnitFeedCursor>;
  readonly horizonMs: number;
  readonly load: (options: StoryUnitPageOptions) => Effect.Effect<StoryUnitPage, E, R>;
}

export interface SweepFeedResult {
  readonly feed: StorySweepFeed;
  readonly pages: number;
  readonly changed: number;
  readonly more: boolean;
}

export interface NextFeedCursorOptions {
  readonly after: Option.Option<StoryUnitFeedCursor>;
  readonly page: Pick<StoryUnitPage, "cursor" | "done">;
  readonly horizonMs: number;
}

export interface SaveSweepCursorOptions {
  readonly organizationId: string;
  readonly feed: StorySweepFeed | typeof STORY_REPAIR_CURSOR_FEED;
  readonly cursor: StoryUnitFeedCursor;
}

export interface CommitStoryUnitsOptions {
  readonly organizationId: string;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
}

export interface SweepWindowOptions {
  readonly organizationId: string;
  readonly horizonMs: number;
}

export interface TombstonePageOptions extends StoryUnitPageOptions {
  readonly horizonMs: number;
}

export interface DropConversationUnitsOptions {
  readonly organizationId: string;
  readonly postIds: ReadonlyArray<string>;
}

export interface DropDmWindowsOptions extends SweepWindowOptions {
  readonly messageIds: ReadonlyArray<string>;
}

export interface DropDmWindowUnitsOptions {
  readonly organizationId: string;
  readonly sourceKeys: ReadonlyArray<string>;
}
