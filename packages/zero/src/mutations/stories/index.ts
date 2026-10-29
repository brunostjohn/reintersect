import { storyBriefClientMutators } from "#mutations/stories/brief";
import { storyComposeClientMutators } from "#mutations/stories/compose";
import { storyCreateClientMutators } from "#mutations/stories/create";
import { storyGuidanceClientMutators } from "#mutations/stories/guidance";
import { storyLifecycleClientMutators } from "#mutations/stories/lifecycle";
import { storyReactionClientMutators } from "#mutations/stories/reactions";
import { storyReadClientMutators } from "#mutations/stories/reads";
import { storyRunClientMutators } from "#mutations/stories/runs";
import { storySourceClientMutators } from "#mutations/stories/sources";

export {
  STORY_COMPOSING_MESSAGE,
  STORY_GATE_REFUSED_MESSAGE,
  STORY_MERGE_NARROWER_MESSAGE,
  STORY_UNAVAILABLE_MESSAGE,
} from "#mutations/stories/access";
export {
  STORY_COMPOSE_RETRY_REFUSED_MESSAGE,
  STORY_THREAD_REFUSED_MESSAGE,
  workingStoryTitle,
} from "#mutations/stories/compose";
export { STORY_AUDIENCE_REFUSED_MESSAGE } from "#mutations/stories/create";
export {
  STORY_GUIDANCE_FULL_MESSAGE,
  STORY_GUIDANCE_PERSON_RETIRED_REASON,
} from "#mutations/stories/guidance";
export * from "#mutations/stories/schemas";
export { STORY_SOURCE_UNAVAILABLE_MESSAGE } from "#mutations/stories/sourceTargets";

export const storyClientMutators = {
  ...storyCreateClientMutators,
  ...storyComposeClientMutators,
  ...storyReactionClientMutators,
  ...storyLifecycleClientMutators,
  ...storySourceClientMutators,
  ...storyRunClientMutators,
  ...storyGuidanceClientMutators,
  ...storyBriefClientMutators,
  ...storyReadClientMutators,
};
