import { STORY_MERGE_NARROWER_MESSAGE } from "@reintersect/zero/mutations";
import { Array, Schema } from "effect";
import { STORIES_PAGE_SIZE } from "$lib/components/stories/storiesPage";

export const STORY_MERGE_SHOWN = STORIES_PAGE_SIZE;

export const STORY_MERGE_QUERY_LIMIT = STORY_MERGE_SHOWN + 1;

interface StoryMergeOptionsOptions<Row extends { readonly id: string }> {
  readonly rows: ReadonlyArray<Row>;
  readonly storyId: string;
}

const StoryMergeRefusalSchema = Schema.Struct({
  type: Schema.Literal("app"),
  message: Schema.Literal(STORY_MERGE_NARROWER_MESSAGE),
});

export const isStoryMergeRefusal = Schema.is(StoryMergeRefusalSchema);

export const storyMergeOptions = <Row extends { readonly id: string }>({
  rows,
  storyId,
}: StoryMergeOptionsOptions<Row>) =>
  Array.take(
    Array.filter(rows, ({ id }) => id !== storyId),
    STORY_MERGE_SHOWN,
  );
