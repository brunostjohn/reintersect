import { WriteStoryBriefDefinition } from "#jobDefinitions/writeStoryBrief";
import { implementJob } from "#lib/jobs/index";
import { runStoryBriefJob } from "#stories/brief/job";

export const WriteStoryBrief = implementJob(WriteStoryBriefDefinition, { run: runStoryBriefJob });
