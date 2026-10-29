import type { StoryGate } from "@reintersect/effect/schema";
import type {
  LoadedStoryUnit,
  StoryUnitEligibility,
  StoryUnitFeedCursor,
  StoryUnitKind,
} from "./types.ts";
import { Array, Option, Order, pipe } from "effect";
import { storyUnitTextHash } from "./text.ts";
import { storyUnitGateColumns } from "./types.ts";

export interface StoryUnitOfOptions {
  readonly organizationId: string;
  readonly kind: StoryUnitKind;
  readonly sourceKey: string;
  readonly sourceId: string;
  readonly gate: Option.Option<StoryGate>;
  readonly eligibility: StoryUnitEligibility;
  readonly text: string;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
  readonly participantIds: ReadonlyArray<string>;
  readonly entityKeys: ReadonlyArray<string>;
  readonly resourceKeys: ReadonlyArray<string>;
}

export interface StoryUnitPageOfOptions<A> {
  readonly after: Option.Option<StoryUnitFeedCursor>;
  readonly limit: number;
  readonly rows: ReadonlyArray<A>;
  readonly cursorOf: (row: A) => StoryUnitFeedCursor;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
}

export const sortedKeys = (keys: ReadonlyArray<string>) =>
  pipe(keys, Array.dedupe, Array.sort(Order.string));

export const storyUnitOf = ({
  gate,
  text,
  participantIds,
  entityKeys,
  resourceKeys,
  ...unit
}: StoryUnitOfOptions) => ({
  text,
  draft: {
    ...unit,
    ...storyUnitGateColumns(gate),
    textHash: storyUnitTextHash(text),
    participantIds: sortedKeys(participantIds),
    entityKeys: sortedKeys(entityKeys),
    resourceKeys: sortedKeys(resourceKeys),
  },
});

export const feedCursor = (at: Date, id: string) => ({ at: at.getTime(), id });

export const storyUnitPageOf = <A>({
  after,
  limit,
  rows,
  cursorOf,
  units,
}: StoryUnitPageOfOptions<A>) => ({
  units,
  cursor: Option.orElse(Option.map(Array.last(rows), cursorOf), () => after),
  done: rows.length < limit,
});
