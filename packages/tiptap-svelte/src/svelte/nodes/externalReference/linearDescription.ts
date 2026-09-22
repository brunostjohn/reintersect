import type { JSONContent } from "@tiptap/core";
import type { Token, Tokens } from "marked";
import { htmlToPlainText } from "@reintersect/tiptap/isomorphic";
import { Lexer } from "marked";

const textNode = (text: string, marks: JSONContent["marks"] = []): JSONContent[] =>
  text ? [{ type: "text", text, marks }] : [];

const tokenNodes = (token: Token, marks: JSONContent["marks"] = []): JSONContent[] => {
  const children = (tokens: Token[] = []) => tokens.flatMap((child) => tokenNodes(child, marks));

  switch (token.type) {
    case "space":
    case "def":
      return [];
    case "heading":
      return [{ type: "heading", attrs: { level: token.depth }, content: children(token.tokens) }];
    case "paragraph":
      return [{ type: "paragraph", content: children(token.tokens) }];
    case "blockquote":
      return [{ type: "blockquote", content: children(token.tokens) }];
    case "list":
      return [
        {
          type: token.ordered ? "orderedList" : "bulletList",
          content: token.items.map((item: Tokens.ListItem) => ({
            type: "listItem",
            content: item.tokens.flatMap((child) => tokenNodes(child, marks)),
          })),
        },
      ];
    case "strong":
    case "em":
    case "del": {
      const mark = { strong: "bold", em: "italic", del: "strike" }[token.type];
      return (token.tokens ?? []).flatMap((child) => tokenNodes(child, [...marks, { type: mark }]));
    }
    case "codespan":
      return textNode(token.text, [...marks, { type: "code" }]);
    case "code":
      return [{ type: "codeBlock", content: textNode(token.text) }];
    case "br":
    case "hr":
      return [{ type: "hardBreak" }];
    case "link":
      return children(token.tokens);
    case "html": {
      const html = token.raw
        .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
        .replace(/<(script|style|iframe)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, "");

      return html.split(/(<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]\s*>)/gi).flatMap((fragment) => {
        const heading = /^<h([1-6])\b[^>]*>/i.exec(fragment);
        const text = htmlToPlainText(
          fragment.replace(/<\/?(?:p|div|h[1-6]|li|tr|blockquote|br|hr)\b[^>]*>/gi, "\n"),
        );
        const content = (token.block ? text.trim() : text)
          .split(/\n+/)
          .flatMap((line, index) => [
            ...(index > 0 ? [{ type: "hardBreak" }] : []),
            ...textNode(line, marks),
          ]);

        if (!content.length) return [];
        if (heading) return [{ type: "heading", attrs: { level: Number(heading[1]) }, content }];

        return token.block ? [{ type: "paragraph", content }] : content;
      });
    }
    case "image":
    case "escape":
      return textNode(token.text, marks);
    case "text":
      return token.tokens ? children(token.tokens) : textNode(token.text, marks);
    default:
      return textNode(token.raw, marks);
  }
};

export const linearDescriptionDocument = (markdown: string): JSONContent => ({
  type: "doc",
  content: Lexer.lex(markdown).flatMap((token) => tokenNodes(token)),
});
