import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import { getPresetExtensions, type PresetConfig } from "#svelte/editor/presets/index.ts";

export interface SvelteExtensionOptions {
  type: TiptapContentType;
  contexts: Contexts;
  config: PresetConfig;
}

export const getSvelteExtensions = ({
  type,
  contexts,
  config,
}: SvelteExtensionOptions): Extensions => getPresetExtensions(type, contexts, config) as Extensions;
