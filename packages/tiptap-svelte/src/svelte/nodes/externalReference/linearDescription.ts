import type { JSONContent } from "@tiptap/core";
import type { Token } from "marked";
import { htmlToPlainText, quoteRange } from "@reintersect/tiptap/isomorphic";
import { Array } from "effect";
import { Lexer } from "marked";
import { locateMarkdownText, type MarkdownSourceRange } from "./markdownSelection";

interface TextNodeOptions {
  readonly marks?: JSONContent["marks"];
  readonly selection?: MarkdownSourceRange;
}

const textNode = (text: string, { marks = [], selection }: TextNodeOptions = {}): JSONContent[] => {
  if (text === "") return [];
  if (selection === undefined) return [{ type: "text", text, marks }];

  const from = Math.max(0, Math.min(text.length, selection.from));
  const to = Math.max(from, Math.min(text.length, selection.to));
  return [
    { type: "text", text: text.slice(0, from), marks },
    { type: "text", text: text.slice(from, to), marks: [...marks, { type: "citationSelection" }] },
    { type: "text", text: text.slice(to), marks },
  ].filter((node) => node.text !== "");
};

interface TokenNodeOptions {
  readonly token: Token;
  readonly marks?: JSONContent["marks"];
  readonly selection?: MarkdownSourceRange;
}

const tokenNodes = ({ token, marks = [], selection }: TokenNodeOptions): JSONContent[] => {
  const children = (tokens: Token[] = [], childMarks = marks) => {
    const [, nodes] = Array.mapAccum(tokens, 0, (offset, child) => {
      const located = locateMarkdownText({ raw: token.raw, text: child.raw, offset, selection });
      return [
        located.end,
        tokenNodes({ token: child, marks: childMarks, selection: located.selection }),
      ];
    });
    return nodes.flat();
  };
  const leaf = (text: string, leafMarks = marks) => {
    const raw = token.type === "codespan" ? token.raw.replace(/\n/g, " ") : token.raw;
    const prefix = token.type === "codespan" ? (/^`+/.exec(raw)?.[0].length ?? 0) : 0;
    const contentStart =
      token.type === "code" && /^ {0,3}(?:`{3,}|~{3,})/.test(token.raw)
        ? token.raw.indexOf("\n") + 1
        : prefix;
    const located = locateMarkdownText({ raw, text, offset: contentStart, selection });
    return textNode(text, { marks: leafMarks, selection: located.selection });
  };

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
          content: children(token.items),
        },
      ];
    case "list_item":
      return [{ type: "listItem", content: children(token.tokens) }];
    case "strong":
    case "em":
    case "del": {
      const mark = { strong: "bold", em: "italic", del: "strike" }[token.type];
      return children(token.tokens, [...marks, { type: mark }]);
    }
    case "codespan":
      return leaf(token.text, [...marks, { type: "code" }]);
    case "code":
      return [{ type: "codeBlock", content: leaf(token.text) }];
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
            ...textNode(line, { marks }),
          ]);

        if (!content.length) return [];
        if (heading) return [{ type: "heading", attrs: { level: Number(heading[1]) }, content }];

        return token.block ? [{ type: "paragraph", content }] : content;
      });
    }
    case "image":
    case "escape":
      return leaf(token.text);
    case "text":
      return token.tokens ? children(token.tokens) : leaf(token.text);
    default:
      return leaf(token.raw);
  }
};

export const linearDescriptionDocument = (markdown: string, quote?: string): JSONContent => {
  const text = markdown.replace(/\r\n?/g, "\n");
  const selection = quote === undefined ? undefined : (quoteRange(text, quote) ?? undefined);
  const [, nodes] = Array.mapAccum(Lexer.lex(text), 0, (offset, token) => [
    offset + token.raw.length,
    tokenNodes({
      token,
      selection:
        selection === undefined
          ? undefined
          : {
              from: selection.from - offset,
              to: selection.to - offset,
            },
    }),
  ]);
  return { type: "doc", content: nodes.flat() };
};
