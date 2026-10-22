import { CRAWL_WEB_PAGE_JOB_ID, CrawlWebPagePayload } from "#jobs/crawlWebPage/types";
import { defineJob } from "#lib/jobs/defineJob";

export const CRAWL_WEB_PAGE_CONCURRENCY = 4;

export const CrawlWebPageDefinition = defineJob({
  id: CRAWL_WEB_PAGE_JOB_ID,
  payload: CrawlWebPagePayload,
  concurrency: CRAWL_WEB_PAGE_CONCURRENCY,
});
