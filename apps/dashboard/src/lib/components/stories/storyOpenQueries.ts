import type { StorySourceKind } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Duration } from "effect";
import { getStoryHistoryMomentsQuery } from "$lib/components/stories/aside/storyHistory";
import { STORY_RUN_BAR_WINDOW } from "$lib/components/stories/document/runBarState";
import { storyActivityFrom } from "$lib/components/stories/live/liveActivity";
import { storyLiveQueryLimit } from "$lib/components/stories/live/livePaging";

const STORY_RUNS_SINCE_STEP_MS = Duration.toMillis(Duration.minutes(1));

interface StoryAt {
  readonly storyId: string;
  readonly now: number;
}

export const storyRunsSince = (now: number) =>
  Math.floor((now - Duration.toMillis(STORY_RUN_BAR_WINDOW)) / STORY_RUNS_SINCE_STEP_MS) *
  STORY_RUNS_SINCE_STEP_MS;

export const getStoryRunsQuery = ({ storyId, now }: StoryAt) =>
  queries.stories.myRuns({ storyId, since: storyRunsSince(now) });

interface StoryLiveSourcesQueryOptions {
  readonly storyId: string;
  readonly kind: StorySourceKind;
  readonly pages: number;
}

export const getStoryLiveSourcesQuery = ({ storyId, kind, pages }: StoryLiveSourcesQueryOptions) =>
  queries.stories.sources({
    storyId,
    kind,
    limit: storyLiveQueryLimit(pages),
    dir: "backward",
    start: null,
  });

interface StoryActivityQueryOptions {
  readonly storyId: string;
  readonly from: number;
}

export const getStoryActivityQuery = ({ storyId, from }: StoryActivityQueryOptions) =>
  queries.stories.activity({ storyId, from });

export const storyOpenQueries = ({ storyId, now }: StoryAt) => ({
  story: queries.stories.byId({ storyId }),
  phaseChanges: queries.stories.phaseChanges({ storyId }),
  reactions: queries.stories.reactions({ storyId }),
  guidance: queries.stories.guidance({ storyId }),
  settled: queries.stories.settled({ storyId }),
  history: getStoryHistoryMomentsQuery(storyId),
  runs: getStoryRunsQuery({ storyId, now }),
  activity: getStoryActivityQuery({ storyId, from: storyActivityFrom(now) }),
  conversations: getStoryLiveSourcesQuery({ storyId, kind: "conversation", pages: 0 }),
  decisions: getStoryLiveSourcesQuery({ storyId, kind: "decision", pages: 0 }),
});
