import type { JSONContent, MarkdownToken } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";

const requiresPlainText = (tokens: MarkdownToken[]): boolean =>
  tokens.some(
    (token) =>
      token.type === "table" ||
      token.type === "html" ||
      (token.type === "image" && /^data:/i.test(token.href ?? "")) ||
      requiresPlainText(token.tokens ?? []) ||
      requiresPlainText(token.items ?? []),
  );

const clampHeadings = (node: JSONContent): JSONContent => ({
  ...node,
  ...(node.type === "heading"
    ? { attrs: { ...node.attrs, level: Math.min(node.attrs?.level ?? 3, 3) } }
    : {}),
  ...(node.content ? { content: node.content.map(clampHeadings) } : {}),
});

export const PasteMarkdown = Markdown.extend({
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          clipboardTextParser: (text, context, plainText, view) => {
            const { markdown } = this.editor;
            if (!plainText && markdown && !requiresPlainText(markdown.instance.lexer(text))) {
              try {
                const document = view.state.schema.nodeFromJSON(
                  clampHeadings(markdown.parse(text)),
                );
                document.check();
                const hasFormatting = document.content.content.some(
                  (block) =>
                    block.type.name !== "paragraph" ||
                    block.content.content.some((node) => !node.isText || node.marks.length > 0),
                );

                if (hasFormatting) return Slice.maxOpen(document.content);
              } catch (error) {
                if (!(error instanceof RangeError)) throw error;
              }
            }

            const paragraphs = text
              .split(/(?:\r\n?|\n)+/)
              .map((line) =>
                view.state.schema.nodes.paragraph.create(
                  null,
                  line ? view.state.schema.text(line, context.marks()) : undefined,
                ),
              );
            return Slice.maxOpen(Fragment.fromArray(paragraphs));
          },
        },
      }),
    ];
  },
});
