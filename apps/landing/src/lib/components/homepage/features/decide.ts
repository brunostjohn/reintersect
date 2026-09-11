import type { Component } from "svelte";
import type { FeatureArtProps } from "$lib/components/homepage/feature-types";
import ActionOwnersArt from "./ActionOwnersArt.svelte";
import AlternativesArt from "./AlternativesArt.svelte";
import ComposeDecisionArt from "./ComposeDecisionArt.svelte";
import DecisionHistoryArt from "./DecisionHistoryArt.svelte";
import FindDecisionArt from "./FindDecisionArt.svelte";

export const DECIDE_ILLUSTRATIONS: Record<
  "compose-decision" | "alternatives" | "action-owners" | "find-decision" | "decision-history",
  Component<FeatureArtProps>
> = {
  "compose-decision": ComposeDecisionArt,
  alternatives: AlternativesArt,
  "action-owners": ActionOwnersArt,
  "find-decision": FindDecisionArt,
  "decision-history": DecisionHistoryArt,
};
