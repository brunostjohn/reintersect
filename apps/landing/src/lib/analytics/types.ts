import type { PostHogConfig } from "posthog-js";
import type { SiteAnalyticsEvents } from "./landing-events";

export type OrnamentSurface = "sculpture" | "wordmark" | "portrait";

export type OrnamentGesture = "tap" | "drag" | "hover";

export type OrnamentPointer = "touch" | "pen" | "mouse";

export interface OrnamentEngagement {
  gesture: OrnamentGesture;
  pointer: OrnamentPointer;
}

export interface AnalyticsEvents extends SiteAnalyticsEvents {
  landing_ornament_touched: {
    surface: OrnamentSurface;
    gesture: OrnamentGesture;
    pointer_type: OrnamentPointer;
  };
  landing_error_viewed: {
    status: number;
  };
}

export type AnalyticsEventName = keyof AnalyticsEvents;

export interface AnalyticsClient {
  capture: (event: string, properties?: Record<string, unknown>) => unknown;
}

export interface AnalyticsOptions {
  token: string;
  apiHost: string;
  uiHost: string;
  defaults: PostHogConfig["defaults"];
}

export interface QueuedCall {
  event: AnalyticsEventName;
  properties: Record<string, unknown>;
}
