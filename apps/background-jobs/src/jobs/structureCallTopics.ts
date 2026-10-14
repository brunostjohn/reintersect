import { Effect } from "effect";
import { CallTopicsPayload } from "#circleChat/callTopics/schema";
import { structureCallTopics } from "#circleChat/callTopics/structure";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { createJob } from "#lib/jobs/index";

export const StructureCallTopics = createJob({
  id: "structure-call-topics",
  payload: CallTopicsPayload,
  run: Effect.fn("jobs.structureCallTopics")(function* (payload) {
    yield* structureCallTopics(payload).pipe(Effect.provide(DormantCardSearch.Default));
  }),
});
