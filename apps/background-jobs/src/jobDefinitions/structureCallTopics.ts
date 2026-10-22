import { CallTopicsPayload } from "#circleChat/callTopics/schema";
import { defineJob } from "#lib/jobs/defineJob";

export const StructureCallTopicsDefinition = defineJob({
  id: "structure-call-topics",
  payload: CallTopicsPayload,
});
