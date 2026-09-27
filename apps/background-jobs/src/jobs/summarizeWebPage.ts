import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { SUMMARIZE_WEB_PAGE_JOB_ID } from "#services/webPageSummaryScheduling";
import { summarizeWebPage } from "#webPages/summarizeWebPage";

export const SummarizeWebPage = createJob({
  id: SUMMARIZE_WEB_PAGE_JOB_ID,
  payload: Schema.Struct({ webPageId: Schema.String }),
  run: Effect.fn("SummarizeWebPageJob.run")(function* ({ webPageId }) {
    yield* summarizeWebPage(webPageId);
  }),
});
