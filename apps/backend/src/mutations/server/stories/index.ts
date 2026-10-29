import { storyBriefServerMutators } from "#mutations/server/stories/brief";
import { storyComposeServerMutators } from "#mutations/server/stories/compose";
import { storyCreateServerMutators } from "#mutations/server/stories/create";
import { storyGuidanceServerMutators } from "#mutations/server/stories/guidance";
import { storyLifecycleServerMutators } from "#mutations/server/stories/lifecycle";
import { storyMergeServerMutators } from "#mutations/server/stories/merge";
import { storyReactionServerMutators } from "#mutations/server/stories/reactions";
import { storyReadServerMutators } from "#mutations/server/stories/reads";
import { storyRunServerMutators } from "#mutations/server/stories/runs";
import { storySourceServerMutators } from "#mutations/server/stories/sources";

export const storyServerMutators = {
  ...storyCreateServerMutators,
  ...storyComposeServerMutators,
  ...storyReactionServerMutators,
  ...storyLifecycleServerMutators,
  ...storyMergeServerMutators,
  ...storySourceServerMutators,
  ...storyRunServerMutators,
  ...storyGuidanceServerMutators,
  ...storyBriefServerMutators,
  ...storyReadServerMutators,
};
