import { Effect } from "effect";
import { ExtractCodingSessionMemoriesDefinition } from "#jobDefinitions/extractCodingSessionMemories";
import { implementJob } from "#lib/jobs/index";
import { extractCodingSessionMemoriesOnce } from "#memory/codingSession/extraction";

export const ExtractCodingSessionMemories = implementJob(ExtractCodingSessionMemoriesDefinition, {
  run: Effect.fn("jobs.extractCodingSessionMemories")(function* ({ organizationId, sessionId }) {
    yield* extractCodingSessionMemoriesOnce({ organizationId, sessionId });
  }),
});
