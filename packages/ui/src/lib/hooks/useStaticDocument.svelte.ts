import type { JSONContent } from "@tiptap/core";
import type { Contexts } from "$lib/components/tiptap/context";
import { renderToHTMLString } from "@tiptap/static-renderer";
import {
  type ExtensionConfig,
  type ExtensionType,
  getExtensions,
} from "$lib/components/tiptap/extensions/extensions";

export interface StaticDocumentConfig {
  content: JSONContent;
  type: ExtensionType;
  config: ExtensionConfig;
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
        extensions: getExtensions(type, contexts, config),
      });
    });
  }
}

export const useStaticDocument = (options: () => StaticDocumentConfig) =>
  new StaticDocument(options);
