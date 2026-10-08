import type { Token, TokenizerExtension } from "marked";
import type { MathToken, MdxAttributes, MdxToken } from "./types";
import { AGENT_INLINE_TAG_NAMES } from "@reintersect/background-jobs/ai/markdown";
import { Marked } from "marked";

const ATTRIBUTE = /(\w+)=(?:"([^"]*)"|{([^}]*)})/g;
const ATTRIBUTES = String.raw`((?:\s+\w+=(?:"[^"]*"|{[^}]*}))*)`;
const BLOCK_SELF_CLOSING = new RegExp(String.raw`^<([A-Z][a-zA-Z0-9]*)${ATTRIBUTES}\s*\/>`);
const BLOCK_OPENING = new RegExp(String.raw`^<([A-Z][a-zA-Z0-9]*)${ATTRIBUTES}\s*>`);
const INLINE_NAMES = AGENT_INLINE_TAG_NAMES.join("|");
const INLINE_START = new RegExp(`<(?:${INLINE_NAMES})\\b`);
const INLINE_SELF_CLOSING = new RegExp(String.raw`^<(${INLINE_NAMES})${ATTRIBUTES}\s*\/>`);
const BLOCK_START = /\n<([A-Z][a-zA-Z0-9]*)/g;
const BLOCK_MATH = /^\$\$(?:\n((?:\\[\s\S]|[^\\])+?)\n\$\$(?:\n|$)|([^$\n]+?)\$\$(?=\s|$))/;
const INLINE_MATH = /^(\${1,2})(?!\$)((?:[^$\n]|\\\$)*?)\1(?!\d)/;
const CURRENCY =
  /^\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?$|^\d+(?:[.,]\d+)*(?:\s*[,;]\s*\d+(?:[.,]\d+)*)+$/;

const isInlineTag = (name: string) => AGENT_INLINE_TAG_NAMES.some((inline) => inline === name);

const expressionValue = (expression: string) => {
  const trimmed = expression.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number.parseFloat(trimmed);
  if (trimmed === "true" || trimmed === "false") return trimmed === "true";
  return trimmed;
};

export const parseMdxAttributes = (source: string): MdxAttributes =>
  Object.fromEntries(
    Array.from(source.matchAll(ATTRIBUTE), ([, name = "", text, expression]) => [
      name,
      text ?? expressionValue(expression ?? ""),
    ]),
  );

const closingIndex = (src: string, tagName: string, from: number) => {
  const opening = new RegExp(`<${tagName}(?:\\s|>)`, "g");
  const closing = new RegExp(`</${tagName}>`, "g");
  const scan = (position: number, depth: number): number => {
    closing.lastIndex = position;
    opening.lastIndex = position;
    const nextClose = closing.exec(src);
    const nextOpen = opening.exec(src);
    if (!nextClose) return -1;
    if (nextOpen && nextOpen.index < nextClose.index) {
      const tagEnd = src.indexOf(">", nextOpen.index);
      const selfClosing = src
        .slice(nextOpen.index, tagEnd + 1)
        .trimEnd()
        .endsWith("/>");
      return scan(opening.lastIndex, selfClosing ? depth : depth + 1);
    }
    return depth === 1 ? nextClose.index : scan(closing.lastIndex, depth - 1);
  };
  return scan(from, 1);
};

const blockMdx: TokenizerExtension = {
  name: "mdx",
  level: "block",
  start(src) {
    const match = Array.from(src.matchAll(BLOCK_START)).find(([, name = ""]) => !isInlineTag(name));
    return match === undefined ? undefined : match.index + 1;
  },
  tokenizer(src) {
    const selfClosing = BLOCK_SELF_CLOSING.exec(src);
    if (selfClosing && !isInlineTag(selfClosing[1] ?? "")) {
      const [raw, tagName = "", attributes = ""] = selfClosing;
      return { type: "mdx", raw, tagName, attributes: parseMdxAttributes(attributes), tokens: [] };
    }
    const opening = BLOCK_OPENING.exec(src);
    if (!opening) return undefined;
    const [openTag, tagName = "", attributes = ""] = opening;
    const end = closingIndex(src, tagName, openTag.length);
    if (end === -1) return undefined;
    const content = src.slice(openTag.length, end).trim();
    return {
      type: "mdx",
      raw: src.slice(0, end + tagName.length + 3),
      tagName,
      attributes: parseMdxAttributes(attributes),
      tokens: content ? this.lexer.blockTokens(content, []) : [],
    };
  },
};

const inlineMdx: TokenizerExtension = {
  name: "mdx",
  level: "inline",
  start(src) {
    const index = src.search(INLINE_START);
    return index === -1 ? undefined : index;
  },
  tokenizer(src) {
    const match = INLINE_SELF_CLOSING.exec(src);
    if (!match) return undefined;
    const [raw, tagName = "", attributes = ""] = match;
    return { type: "mdx", raw, tagName, attributes: parseMdxAttributes(attributes), tokens: [] };
  },
};

const blockMath: TokenizerExtension = {
  name: "math",
  level: "block",
  tokenizer(src) {
    const match = BLOCK_MATH.exec(src);
    if (!match) return undefined;
    return {
      type: "math",
      raw: match[0],
      text: (match[1] ?? match[2] ?? "").trim(),
      display: true,
    };
  },
};

const inlineMathAt = (src: string) => {
  const match = INLINE_MATH.exec(src);
  if (!match) return undefined;
  const [raw, delimiter, content = ""] = match;
  if (delimiter === "$" && CURRENCY.test(content.trim())) return undefined;
  return { type: "math", raw, text: content.trim(), display: false };
};

const inlineMath: TokenizerExtension = {
  name: "math",
  level: "inline",
  start(src) {
    const index = Array.from(src.matchAll(/\$/g)).find(
      (match) => inlineMathAt(src.slice(match.index)) !== undefined,
    )?.index;
    return index;
  },
  tokenizer: inlineMathAt,
};

const agentMarked = new Marked({
  gfm: true,
  extensions: [blockMath, blockMdx, inlineMdx, inlineMath],
});

export const lexAgentMarkdown = (content: string) => agentMarked.lexer(content);

export const lexAgentInline = (content: string) =>
  agentMarked.Lexer.lexInline(content, agentMarked.defaults);

export const isMdxToken = (token: Token): token is MdxToken =>
  token.type === "mdx" && "tagName" in token && "attributes" in token;

export const isMathToken = (token: Token): token is MathToken =>
  token.type === "math" && "text" in token;
