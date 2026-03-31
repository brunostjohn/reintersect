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

export const useStaticDocument = (getConfig: () => StaticDocumentConfig) => {
  const html = $derived(() => {
    const { content, type, config, contexts } = getConfig();
    if (!content) return "";
    return renderToHTMLString({
      content,
      extensions: getExtensions(type, contexts, config),
    });
  });

  return {
    html,
  };
};
