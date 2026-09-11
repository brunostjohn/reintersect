import type { ChapterId } from "./types";

export type FeatureId =
  | "readable-agents"
  | "threads"
  | "sync-engine"
  | "earlier-work"
  | "compose-decision"
  | "alternatives"
  | "action-owners"
  | "find-decision"
  | "decision-history"
  | "citations"
  | "connections"
  | "mcp"
  | "subscriptions"
  | "multiplayer"
  | "task-context"
  | "connected-tools"
  | "sdk"
  | "semantic-search"
  | "work-aware-agent"
  | "shared-connections"
  | "multiplayer-queue"
  | "cloud-computer"
  | "rich-responses"
  | "shared-head-start"
  | "notifications";

export type FeatureSectionId = ChapterId | "supporting";

export type FeatureSurface = "dialog" | "drawer";

export interface FeatureDefinition {
  id: FeatureId;
  section: FeatureSectionId;
  title: string;
  summary: string;
  detail: string;
}

export interface FeatureSelection {
  feature: FeatureDefinition;
  source: HTMLButtonElement;
  keyboard: boolean;
}

export type OrnamentSurface = "sculpture" | "wordmark" | "portrait";

export type OrnamentGesture = "tap" | "drag" | "hover";

export type OrnamentPointer = "touch" | "pen" | "mouse";

export interface OrnamentEngagement {
  gesture: OrnamentGesture;
  pointer: OrnamentPointer;
}

export interface LandingAnalyticsEvents {
  landing_feature_opened: {
    feature_id: FeatureId;
    section_id: FeatureSectionId;
    surface: FeatureSurface;
  };
  landing_chapter_replayed: {
    chapter_id: ChapterId;
  };
  landing_ornament_touched: {
    surface: OrnamentSurface;
    gesture: OrnamentGesture;
    pointer_type: OrnamentPointer;
  };
  landing_error_viewed: {
    status: number;
  };
}

export type FeatureMotionMode = "reduced" | "keyboard" | "drawer" | "expansion";

export interface FeatureMotionOptions {
  panel: HTMLElement;
  source: HTMLElement;
  overlay: HTMLElement | null;
  keyboard: boolean;
  reducedMotion: boolean;
  isDrawer: () => boolean;
}

export interface FeatureAnimationOptions {
  element: HTMLElement;
  frames: Keyframe[];
  duration: number;
  easing: string;
  fill: FillMode;
}

export interface FeatureArtProps {
  expanded: boolean;
}
