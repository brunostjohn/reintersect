import { DistillStoriesDefinition } from "#jobDefinitions/distillStories";
import { implementJob } from "#lib/jobs/index";
import { runDistillFanOut } from "#stories/distill/fanOut";

export const DistillStories = implementJob(DistillStoriesDefinition, {
  run: () => runDistillFanOut,
});
