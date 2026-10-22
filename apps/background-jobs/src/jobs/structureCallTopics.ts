import { Effect } from "effect";
import { structureCallTopics } from "#circleChat/callTopics/structure";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { StructureCallTopicsDefinition } from "#jobDefinitions/structureCallTopics";
import { implementJob } from "#lib/jobs/index";

export const StructureCallTopics = implementJob(StructureCallTopicsDefinition, {
  run: Effect.fn("jobs.structureCallTopics")(function* (payload) {
    yield* structureCallTopics(payload).pipe(Effect.provide(DormantCardSearch.Default));
  }),
});
