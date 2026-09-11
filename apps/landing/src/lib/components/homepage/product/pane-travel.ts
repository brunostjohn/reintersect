import {
  CAMERA_TRAVEL_MS,
  clamp,
  cssEase,
  PANE_TRAVEL_MS,
} from "$lib/components/homepage/chapter-timeline-shared";

export const MAX_PANE_SPEED_PX_PER_MS = 1.2;
export const STRETCHED_PANE_SPEED_PX_PER_MS = 2.6;
export const TIMELINE_PANE_REACH_PX = PANE_TRAVEL_MS * MAX_PANE_SPEED_PX_PER_MS;

export const paneTravelDurationMs = (distancePx: number) =>
  Math.min(
    PANE_TRAVEL_MS + CAMERA_TRAVEL_MS,
    Math.max(PANE_TRAVEL_MS, Math.abs(distancePx) / STRETCHED_PANE_SPEED_PX_PER_MS),
  );

interface PaneTravelProgressOptions {
  distancePx: number;
  elapsedMs: number;
  startAt: number;
  travel: number;
}

export const paneTravelProgress = ({
  distancePx,
  elapsedMs,
  startAt,
  travel,
}: PaneTravelProgressOptions) => {
  if (Math.abs(distancePx) <= TIMELINE_PANE_REACH_PX) return travel;

  return cssEase(clamp((elapsedMs - startAt) / paneTravelDurationMs(distancePx)));
};
