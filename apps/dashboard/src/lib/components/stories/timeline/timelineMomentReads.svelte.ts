import type { StoryTimelineMomentsRow } from "@reintersect/zero";
import type { TimelineMoment, TimelineMomentBlock } from "./types";
import { STORY_TIMELINE_STORIES_LIMIT } from "@reintersect/zero";
import { Array, Option, Order, pipe } from "effect";
import { SvelteMap } from "svelte/reactivity";

const NO_MOMENTS: ReadonlyArray<TimelineMoment> = [];

export interface SettledMomentBlock {
  readonly rows: ReadonlyArray<StoryTimelineMomentsRow>;
  readonly storyIds: ReadonlySet<string>;
  readonly moments: ReadonlyMap<string, ReadonlyArray<TimelineMoment>>;
}

export interface TimelineMomentBlockRead {
  readonly settled: SettledMomentBlock | undefined;
}

interface SettleOptions {
  readonly last: SettledMomentBlock | undefined;
  readonly rows: ReadonlyArray<StoryTimelineMomentsRow>;
  readonly storyIds: ReadonlyArray<string>;
}

interface TimelineMomentReadsOptions {
  readonly storyIds: () => ReadonlyArray<string>;
}

export const timelineMomentBlocks = (storyIds: ReadonlyArray<string>) =>
  Array.map(
    Array.chunksOf(storyIds, STORY_TIMELINE_STORIES_LIMIT),
    (chunk, index): TimelineMomentBlock => ({
      key: `block-${index}`,
      storyIds: Array.sort(chunk, Order.string),
    }),
  );

export const storyMoments = (story: StoryTimelineMomentsRow) =>
  Array.filterMap(story.sources, (source) =>
    Option.map(
      Option.fromNullable(source.momentKind),
      (kind): TimelineMoment => ({
        id: source.id,
        kind,
        at: source.occurredAt,
        title: source.momentTitle?.trim() || null,
        storyId: story.id,
        sourceKind: source.kind,
        postId: source.postId,
        callId: source.callId,
        decisionId: source.decisionId,
      }),
    ),
  );

const sameIds = (settled: SettledMomentBlock, storyIds: ReadonlyArray<string>) =>
  settled.storyIds.size === storyIds.length &&
  Array.every(storyIds, (id) => settled.storyIds.has(id));

export const settleMomentBlock = ({ last, rows, storyIds }: SettleOptions) => {
  if (last !== undefined && last.rows === rows && sameIds(last, storyIds)) return last;

  return {
    rows,
    storyIds: new Set(storyIds),
    moments: new Map(Array.map(rows, (story) => [story.id, storyMoments(story)] as const)),
  };
};

export class TimelineMomentReads {
  readonly #reads = new SvelteMap<string, TimelineMomentBlockRead>();
  readonly #blocks: ReadonlyArray<TimelineMomentBlock>;
  readonly #blockOf: ReadonlyMap<string, string>;

  constructor({ storyIds }: TimelineMomentReadsOptions) {
    this.#blocks = $derived(timelineMomentBlocks(storyIds()));
    this.#blockOf = $derived(
      new Map(
        Array.flatMap(this.#blocks, (block) =>
          Array.map(block.storyIds, (id) => [id, block.key] as const),
        ),
      ),
    );
  }

  get blocks() {
    return this.#blocks;
  }

  register = (blockKey: string, read: TimelineMomentBlockRead) => {
    this.#reads.set(blockKey, read);

    return () => {
      if (this.#reads.get(blockKey) === read) this.#reads.delete(blockKey);
    };
  };

  momentsFor = (storyId: string) => {
    const covering = (read: TimelineMomentBlockRead | undefined) =>
      pipe(
        Option.fromNullable(read?.settled),
        Option.filter((block) => block.storyIds.has(storyId)),
      );
    const settled = pipe(
      covering(this.#reads.get(this.#blockOf.get(storyId) ?? "")),
      Option.orElse(() => Array.findFirst(this.#reads.values(), covering)),
    );

    return Option.match(settled, {
      onNone: (): ReadonlyArray<TimelineMoment> | undefined => undefined,
      onSome: (block) => block.moments.get(storyId) ?? NO_MOMENTS,
    });
  };
}
