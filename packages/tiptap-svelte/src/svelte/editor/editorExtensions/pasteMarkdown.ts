import type { JSONContent, MarkdownToken } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";

const TABLE_CELL_LINE_BREAK = /^<br\s*\/?>$/i;

const isTableCellLineBreak = (token: MarkdownToken) =>
  token.type === "html" && TABLE_CELL_LINE_BREAK.test(token.raw ?? "");

const tableCellTokens = (token: MarkdownToken): MarkdownToken[] =>
  token.type === "table"
    ? [...(token.header ?? []), ...(token.rows ?? []).flat()]
        .flatMap((cell: MarkdownToken) => cell.tokens ?? [])
        .filter((cellToken: MarkdownToken) => !isTableCellLineBreak(cellToken))
    : [];

const requiresPlainText = (tokens: MarkdownToken[], tables: boolean): boolean =>
  tokens.some(
    (token) =>
      (token.type === "table" && !tables) ||
      token.type === "html" ||
      (token.type === "image" && /^data:/i.test(token.href ?? "")) ||
      requiresPlainText(token.tokens ?? [], tables) ||
      requiresPlainText(token.items ?? [], tables) ||
      requiresPlainText(tableCellTokens(token), tables),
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
            const tables = view.state.schema.nodes.table !== undefined;

            if (
              !plainText &&
              markdown &&
              !requiresPlainText(markdown.instance.lexer(text), tables)
            ) {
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
