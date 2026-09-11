import type { PostHogConfig } from "posthog-js";
import type { LandingAnalyticsEvents } from "$lib/components/homepage/feature-types";

export type WaitlistSurface = "hero" | "closing";

export interface AnalyticsEvents extends LandingAnalyticsEvents {
  waitlist_joined: {
    email: string;
    surface: WaitlistSurface;
  };
}

export type AnalyticsEventName = keyof AnalyticsEvents;

export interface AnalyticsClient {
  capture: (event: string, properties?: Record<string, unknown>) => unknown;
  identify: (distinctId: string) => unknown;
}

export interface AnalyticsOptions {
  token: string;
  apiHost: string;
  uiHost: string;
  defaults: PostHogConfig["defaults"];
}

export type QueuedCall =
  | { kind: "capture"; event: AnalyticsEventName; properties: Record<string, unknown> }
  | { kind: "identify"; distinctId: string };
