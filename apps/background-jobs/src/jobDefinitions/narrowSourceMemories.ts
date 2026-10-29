import { defineJob } from "#lib/jobs/defineJob";
import {
  NARROW_SOURCE_MEMORIES_JOB,
  NarrowSourceMemoriesPayload,
} from "#memory/sourceNarrowing/contract";

export const NarrowSourceMemoriesDefinition = defineJob({
  id: NARROW_SOURCE_MEMORIES_JOB,
  payload: NarrowSourceMemoriesPayload,
});
