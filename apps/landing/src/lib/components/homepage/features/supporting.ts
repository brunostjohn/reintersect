import type { Component } from "svelte";
import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
import CloudComputerArt from "./CloudComputerArt.svelte";
import MultiplayerQueueArt from "./MultiplayerQueueArt.svelte";
import NotificationsArt from "./NotificationsArt.svelte";
import RichResponsesArt from "./RichResponsesArt.svelte";
import SdkArt from "./SdkArt.svelte";
import SemanticSearchArt from "./SemanticSearchArt.svelte";
import SharedConnectionsArt from "./SharedConnectionsArt.svelte";
import SharedHeadStartArt from "./SharedHeadStartArt.svelte";
import WorkAwareAgentArt from "./WorkAwareAgentArt.svelte";

export const SUPPORTING_ILLUSTRATIONS: Record<
  | "notifications"
  | "semantic-search"
  | "work-aware-agent"
  | "shared-connections"
  | "multiplayer-queue"
  | "cloud-computer"
  | "rich-responses"
  | "shared-head-start"
  | "sdk",
  Component<FeatureArtProps>
> = {
  notifications: NotificationsArt,
  "semantic-search": SemanticSearchArt,
  "work-aware-agent": WorkAwareAgentArt,
  "shared-connections": SharedConnectionsArt,
  "multiplayer-queue": MultiplayerQueueArt,
  "cloud-computer": CloudComputerArt,
  "rich-responses": RichResponsesArt,
  "shared-head-start": SharedHeadStartArt,
  sdk: SdkArt,
};
