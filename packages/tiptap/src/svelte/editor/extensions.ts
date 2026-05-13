import type { Extensions } from "@tiptap/core";
import type { TiptapContentType } from "@/isomorphic";
import type { Contexts } from "@/lib/svelte";
import { getPresetExtensions, type PresetConfig } from "@/svelte/editor/presets";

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
