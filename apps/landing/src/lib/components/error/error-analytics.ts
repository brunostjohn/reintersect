import type { AnalyticsEvents } from "$lib/analytics/types";
import { capture } from "$lib/analytics";

export const captureErrorViewed = (properties: AnalyticsEvents["landing_error_viewed"]) => {
  try {
    capture("landing_error_viewed", properties);
  } catch {
    return;
  }
};
