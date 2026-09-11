import type { Component } from "svelte";
import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
import CitationsArt from "./CitationsArt.svelte";
import ConnectionsArt from "./ConnectionsArt.svelte";
import McpArt from "./McpArt.svelte";

export const REMEMBER_ILLUSTRATIONS: Record<
  "citations" | "connections" | "mcp",
  Component<FeatureArtProps>
> = {
  citations: CitationsArt,
  connections: ConnectionsArt,
  mcp: McpArt,
};
