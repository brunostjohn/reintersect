import type { Component } from "svelte";
import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
import EarlierWorkArt from "./EarlierWorkArt.svelte";
import ReadableAgentsArt from "./ReadableAgentsArt.svelte";
import SyncEngineArt from "./SyncEngineArt.svelte";
import ThreadsArt from "./ThreadsArt.svelte";

export const DISCUSS_ILLUSTRATIONS: Record<
  "readable-agents" | "threads" | "sync-engine" | "earlier-work",
  Component<FeatureArtProps>
> = {
  "readable-agents": ReadableAgentsArt,
  threads: ThreadsArt,
  "sync-engine": SyncEngineArt,
  "earlier-work": EarlierWorkArt,
};
