import type { StoryRunStage } from "#evals/stories/runs/types";
import type { StorySuite } from "#evals/stories/types";
import type { StoryTask } from "#stories/model/routes";
import { Array } from "effect";
import { loadStoryTaskRoute } from "#stories/model/routes";

export interface StoryBakeOffStage {
  readonly stage: StoryRunStage;
  readonly suite: StorySuite;
  readonly tasks: Array.NonEmptyReadonlyArray<StoryTask>;
  readonly calls: Array.NonEmptyReadonlyArray<StoryTask>;
  readonly judged: boolean;
}

export const THEME_JUDGE_STAGE: StoryBakeOffStage = {
  stage: "themeJudge",
  suite: "themes",
  tasks: ["theme"],
  calls: ["theme"],
  judged: false,
};

export const WRITER_STAGE: StoryBakeOffStage = {
  stage: "writer",
  suite: "write",
  tasks: ["write"],
  calls: ["write"],
  judged: true,
};

export const LONGITUDINAL_WRITER_STAGE: StoryBakeOffStage = {
  stage: "writer",
  suite: "longitudinal",
  tasks: ["write"],
  calls: ["write", "distill"],
  judged: false,
};

export const INTERACTIVE_STAGE: StoryBakeOffStage = {
  stage: "interactive",
  suite: "interactive",
  tasks: ["segment", "steer"],
  calls: ["segment", "steer"],
  judged: true,
};

export const LEAKS_STAGE: StoryBakeOffStage = {
  stage: "leaks",
  suite: "leaks",
  tasks: ["brief", "distill"],
  calls: ["brief", "distill"],
  judged: false,
};

export const STORY_SELECTION_MARGIN_POINTS = 2;

export const stageRoute = (stage: StoryBakeOffStage) =>
  loadStoryTaskRoute(Array.headNonEmpty(stage.tasks));
