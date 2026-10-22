import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { SUMMARIZE_WEB_PAGE_JOB_ID } from "#services/webPageSummaryScheduling";

export const SummarizeWebPageDefinition = defineJob({
  id: SUMMARIZE_WEB_PAGE_JOB_ID,
  payload: Schema.Struct({ webPageId: Schema.String }),
});
