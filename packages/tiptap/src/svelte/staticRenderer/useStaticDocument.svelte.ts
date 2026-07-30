import type { JSONContent } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import { renderToHTMLString } from "@tiptap/static-renderer";
import {
  getPresetExtensions,
  type PresetConfig,
  type PresetType,
} from "#svelte/editor/presets/index.ts";

export interface StaticDocumentConfig {
  content: JSONContent;
  type: PresetType;
  config: PresetConfig;
  contexts: Contexts;
}

class StaticDocument {
  #getOptions: () => StaticDocumentConfig;
  html = $state("");

  constructor(options: () => StaticDocumentConfig) {
    this.#getOptions = options;

    $effect(() => {
      const { content, type, config, contexts } = this.#getOptions();
      if (!content) {
        this.html = "";
        return;
      }

      this.html = renderToHTMLString({
        content,
        extensions: getPresetExtensions(type, contexts, config),
      });
    });
  }
}

export const useStaticDocument = (options: () => StaticDocumentConfig) =>
  new StaticDocument(options);
