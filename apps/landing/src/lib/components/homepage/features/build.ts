import type { Component } from "svelte";
import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
import ConnectedToolsArt from "./ConnectedToolsArt.svelte";
import MultiplayerArt from "./MultiplayerArt.svelte";
import SubscriptionsArt from "./SubscriptionsArt.svelte";
import TaskContextArt from "./TaskContextArt.svelte";

export const BUILD_ILLUSTRATIONS: Record<
  "subscriptions" | "multiplayer" | "task-context" | "connected-tools",
  Component<FeatureArtProps>
> = {
  "connected-tools": ConnectedToolsArt,
  multiplayer: MultiplayerArt,
  subscriptions: SubscriptionsArt,
  "task-context": TaskContextArt,
};
