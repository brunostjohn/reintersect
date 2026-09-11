import type { Component } from "svelte";
import type { FeatureArtProps, FeatureId } from "$lib/components/homepage/feature-types";
import { BUILD_ILLUSTRATIONS } from "./build";
import { DECIDE_ILLUSTRATIONS } from "./decide";
import { DISCUSS_ILLUSTRATIONS } from "./discuss";
import { REMEMBER_ILLUSTRATIONS } from "./remember";
import { SUPPORTING_ILLUSTRATIONS } from "./supporting";

export const ILLUSTRATIONS: Record<FeatureId, Component<FeatureArtProps>> = {
  ...DISCUSS_ILLUSTRATIONS,
  ...DECIDE_ILLUSTRATIONS,
  ...REMEMBER_ILLUSTRATIONS,
  ...BUILD_ILLUSTRATIONS,
  ...SUPPORTING_ILLUSTRATIONS,
};
