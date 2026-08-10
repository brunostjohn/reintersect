import type { JSONContent } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import type { PresetConfig, PresetType } from "#svelte/editor/presets/index.ts";
import { renderStaticHTML } from "./staticRenderCache";

export interface StaticDocumentConfig {
  content: JSONContent;
  type: PresetType;
  config: PresetConfig;
  contexts: Contexts;
  memoKey: string;
}

class StaticDocument {
  html: string;

  constructor(options: () => StaticDocumentConfig) {
    this.html = $derived.by(() => {
      const config = options();
      if (!config.content) return "";
      return renderStaticHTML(config);
    });
  }
}

export const useStaticDocument = (options: () => StaticDocumentConfig) =>
  new StaticDocument(options);
