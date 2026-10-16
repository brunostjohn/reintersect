import type { Extensions } from "@tiptap/core";
import { getDecisionDetailsExtensions, Provenance } from "@reintersect/tiptap/isomorphic";
import { getPostsPreset, type PostsPresetConfig } from "./posts";

export type DecisionsPresetConfig = PostsPresetConfig;

export const getDecisionsPreset = (config: DecisionsPresetConfig): Extensions => [
  ...getPostsPreset(
    { ...config, editable: false },
    { referenceBlocks: false, polls: false, integrationBlocks: false },
  ),
  Provenance().baseMarkCreate(),
  ...getDecisionDetailsExtensions(),
];
