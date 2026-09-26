import type { ScheduleWebPageCrawlOptions } from "./types";
import { Context, type Effect } from "effect";

export interface WebPageCrawlSchedulerService {
  readonly scheduleCrawl: (options: ScheduleWebPageCrawlOptions) => Effect.Effect<void>;
}

export class WebPageCrawlScheduler extends Context.Tag("@reintersect/effect/WebPageCrawlScheduler")<
  WebPageCrawlScheduler,
  WebPageCrawlSchedulerService
>() {}
