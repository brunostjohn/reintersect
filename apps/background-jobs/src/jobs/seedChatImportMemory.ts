import { Effect } from "effect";
import { seedChatImportMemory } from "#chatImport/memorySeed";
import { SeedChatImportMemoryDefinition } from "#jobDefinitions/seedChatImportMemory";
import { implementJob } from "#lib/jobs/index";

export const SeedChatImportMemory = implementJob(SeedChatImportMemoryDefinition, {
  run: Effect.fn("SeedChatImportMemoryJob.run")(function* ({ importId, startedAtMs }) {
    yield* seedChatImportMemory({ importId, startedAtMs });
  }),
});
