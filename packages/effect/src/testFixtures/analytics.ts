import { Layer } from "effect";
import { AnalyticsService } from "@/services";
import { PosthogTestLayer } from "@/testFixtures/posthog";

export const AnalyticsTestLayer = AnalyticsService.Default.pipe(
  Layer.provideMerge(PosthogTestLayer),
);
