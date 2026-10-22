import { Effect } from "effect";
import { SummarizeWebPageDefinition } from "#jobDefinitions/summarizeWebPage";
import { implementJob } from "#lib/jobs/index";
import { summarizeWebPage } from "#webPages/summarizeWebPage";

export const SummarizeWebPage = implementJob(SummarizeWebPageDefinition, {
  run: Effect.fn("SummarizeWebPageJob.run")(function* ({ webPageId }) {
    yield* summarizeWebPage(webPageId);
  }),
});
