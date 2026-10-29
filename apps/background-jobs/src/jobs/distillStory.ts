import { DistillStoryDefinition } from "#jobDefinitions/distillStory";
import { implementJob } from "#lib/jobs/index";
import { logStoryDistillFailure, runStoryDistill } from "#stories/distill/run";

export const DistillStory = implementJob(DistillStoryDefinition, {
  run: runStoryDistill,
  onFinalFailure: logStoryDistillFailure,
});
