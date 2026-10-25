import { Effect } from "effect";
import { structureVoiceMemoTopics } from "#circleChat/callTopics/memoTopics";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { StructureVoiceMemoTopicsDefinition } from "#jobDefinitions/structureVoiceMemoTopics";
import { implementJob } from "#lib/jobs/index";

export const StructureVoiceMemoTopics = implementJob(StructureVoiceMemoTopicsDefinition, {
  run: Effect.fn("jobs.structureVoiceMemoTopics")(function* (payload) {
    yield* structureVoiceMemoTopics(payload).pipe(Effect.provide(DormantCardSearch.Default));
  }),
});
