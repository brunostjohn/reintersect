import type {
  LandingAnalyticsEvents,
  OrnamentEngagement,
  OrnamentGesture,
  OrnamentSurface,
} from "./feature-types";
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

export const captureOrnamentTouched = (
  properties: LandingAnalyticsEvents["landing_ornament_touched"],
) => {
  try {
    capture("landing_ornament_touched", properties);
  } catch {
    return;
  }
};

export const createOrnamentCapture = (surface: OrnamentSurface) => {
  const captured = new Set<OrnamentGesture>();

  return ({ gesture, pointer }: OrnamentEngagement) => {
    if (captured.has(gesture)) return;

    captured.add(gesture);
    captureOrnamentTouched({ surface, gesture, pointer_type: pointer });
  };
};
