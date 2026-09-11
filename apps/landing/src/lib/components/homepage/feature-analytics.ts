import type { LandingAnalyticsEvents } from "./feature-types";
import { capture } from "$lib/analytics";

export const captureFeatureOpened = (
  properties: LandingAnalyticsEvents["landing_feature_opened"],
) => {
  try {
    capture("landing_feature_opened", properties);
  } catch {
    return;
  }
};

export const captureChapterReplayed = (
  properties: LandingAnalyticsEvents["landing_chapter_replayed"],
) => {
  try {
    capture("landing_chapter_replayed", properties);
  } catch {
    return;
  }
};
