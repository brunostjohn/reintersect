import { Schema } from "effect";
import { DM_STRUCTURE_JOB } from "#dmExtras/constants";
import { defineJob } from "#lib/jobs/defineJob";

export const StructureDmPairDefinition = defineJob({
  id: DM_STRUCTURE_JOB,
  payload: Schema.Struct({ pairKey: Schema.String, deadlineAt: Schema.Number }),
});
