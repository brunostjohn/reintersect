import type { SceneId } from "$lib/components/scenes/types";
import { capture } from "./index";

export type CtaSurface =
  | "nav"
  | "hero"
  | "pile"
  | "bento"
  | "faq"
  | "first_steps"
  | "close"
  | "about"
  | "compare"
  | "integrations"
  | "desktop"
  | "error";

export type CtaDestination = "signup" | "signin" | "talk" | "download" | "app" | "developers";

export type CopiedCommand = "create_app";

export type DemoAction = "pause" | "play" | "replay" | "seek";

export interface SiteAnalyticsEvents {
  landing_cta_clicked: { surface: CtaSurface; destination: CtaDestination };
  landing_demo_controlled: { scene: SceneId; action: DemoAction };
  landing_scene_reached: { scene: SceneId };
  landing_integrations_searched: { query: string; category: string | null; results: number };
  landing_command_copied: { surface: CtaSurface; command: CopiedCommand };
}

const reachedScenes = new Set<SceneId>();

export const captureCtaClicked = (properties: SiteAnalyticsEvents["landing_cta_clicked"]) => {
  capture("landing_cta_clicked", properties);
};

export const captureDemoControlled = (
  properties: SiteAnalyticsEvents["landing_demo_controlled"],
) => {
  capture("landing_demo_controlled", properties);
};

export const captureSceneReached = (properties: SiteAnalyticsEvents["landing_scene_reached"]) => {
  if (reachedScenes.has(properties.scene)) return;

  reachedScenes.add(properties.scene);
  capture("landing_scene_reached", properties);
};

export const captureIntegrationsSearched = (
  properties: SiteAnalyticsEvents["landing_integrations_searched"],
) => {
  capture("landing_integrations_searched", properties);
};

export const captureCommandCopied = (properties: SiteAnalyticsEvents["landing_command_copied"]) => {
  capture("landing_command_copied", properties);
};
