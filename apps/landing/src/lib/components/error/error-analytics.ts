import type { LandingAnalyticsEvents } from "$lib/components/homepage/feature-types";
import { capture } from "$lib/analytics";

export const captureErrorViewed = (properties: LandingAnalyticsEvents["landing_error_viewed"]) => {
  try {
    capture("landing_error_viewed", properties);
  } catch {
    return;
  }
};
