import type { CodeBlockLowlightOptions } from "@tiptap/extension-code-block-lowlight";
import type { Contexts } from "#lib/svelte/index.ts";
import { lowlight } from "@reintersect/tiptap/isomorphic/codeBlock";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import CodeBlockView from "./CodeBlockView.svelte";

export interface CodeBlockOptions extends CodeBlockLowlightOptions {
  contexts: Contexts;
}

export const CodeBlock = CodeBlockLowlight.extend<CodeBlockOptions>({
  addOptions() {
    const parent = this.parent?.();

    return {
      ...parent,
      lowlight: parent?.lowlight ?? lowlight,
      languageClassPrefix: parent?.languageClassPrefix ?? "language-",
      exitOnTripleEnter: parent?.exitOnTripleEnter ?? true,
      exitOnArrowDown: parent?.exitOnArrowDown ?? true,
      defaultLanguage: parent?.defaultLanguage ?? null,
      enableTabIndentation: parent?.enableTabIndentation ?? false,
      tabSize: parent?.tabSize ?? 4,
      HTMLAttributes: parent?.HTMLAttributes ?? {},
      contexts: new Map(),
    };
  },

  addNodeView() {
    return SvelteNodeViewRenderer(CodeBlockView, this.options.contexts, {
      attrs: {
        class: "block-node",
      },
    });
  },
});

/** Configured code block extension shared by the posts/messages/comments presets. */
export const createCodeBlock = (contexts: Contexts) =>
  CodeBlock.configure({
    lowlight,
    defaultLanguage: "typescript",
    contexts,
  });
