import { Layer } from "effect";
import { AnalyticsService } from "#services/analytics/index";
import { PosthogTestLayer } from "#testFixtures/posthog";

export const AnalyticsTestLayer = AnalyticsService.Default.pipe(
  Layer.provideMerge(PosthogTestLayer),
);
