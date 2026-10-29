import type { RequestRegateRequest } from "#mutations/server/stories/types";
import { defer } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { StoryScheduler } from "#mutations/server/stories/scheduler";

export const deferStoryRegate = (request: RequestRegateRequest) =>
  defer(Effect.flatMap(StoryScheduler, (scheduler) => scheduler.requestRegate(request)));
