import { Effect } from "effect";
import { ExtractPostMemoriesDefinition } from "#jobDefinitions/extractPostMemories";
import { implementJob } from "#lib/jobs/index";
import { extractPostMemoriesOnce } from "#memory/postExtraction";

export const ExtractPostMemories = implementJob(ExtractPostMemoriesDefinition, {
  run: Effect.fn("jobs.extractPostMemories")(function* ({ postId }) {
    yield* extractPostMemoriesOnce({ postId });
  }),
});
