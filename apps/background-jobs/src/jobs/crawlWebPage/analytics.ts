import type { CrawlResult, CrawlWebPagePayload } from "./types";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect } from "effect";

export interface CaptureWebReferenceResolvedOptions extends CrawlResult {
  readonly payload: CrawlWebPagePayload;
  readonly durationMs: number;
}

export const captureWebReferenceResolved = Effect.fn("jobs.crawlWebPage.analytics")(function* ({
  contentSource,
  durationMs,
  failure,
  hasFavicon,
  hasImage,
  outcome,
  payload: { requestedBy, trigger },
}: CaptureWebReferenceResolvedOptions) {
  const analytics = yield* AnalyticsService;

  if (trigger === "sweep" || requestedBy === undefined) return;

  yield* analytics.forSubject(requestedBy).capture("web_reference_resolved", {
    trigger,
    outcome,
    failure_category: failure ?? "none",
    content_source: contentSource ?? "none",
    has_image: hasImage,
    has_favicon: hasFavicon,
    duration_ms: durationMs,
  });
});
