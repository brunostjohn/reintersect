import type { Extension } from "svelte-streamdown";
import { AGENT_INLINE_TAG_NAMES } from "@reintersect/background-jobs/ai/markdown";
import { customEmojiShortcode } from "./customEmojiExtension";

const OPENING_TAG = new RegExp(`<(?:${AGENT_INLINE_TAG_NAMES.join("|")})`);
const SELF_CLOSING_TAG = new RegExp(
  `^<(${AGENT_INLINE_TAG_NAMES.join("|")})((?:\\s+[a-zA-Z]+="[^"]*")*)\\s*/>`,
);
const ATTRIBUTE = /([a-zA-Z]+)="([^"]*)"/g;

const parseAttributes = (source: string) =>
  Object.fromEntries(Array.from(source.matchAll(ATTRIBUTE), ([, name, value]) => [name, value]));

const inlineAgentTag: Extension = {
  name: "mdx",
  level: "inline",
  start: (source) => {
    const index = source.search(OPENING_TAG);

    return index === -1 ? undefined : index;
  },
  tokenizer: (source) => {
    const match = SELF_CLOSING_TAG.exec(source);

    if (!match) return undefined;

    return {
      type: "mdx",
      raw: match[0],
      tagName: match[1] ?? "",
      attributes: parseAttributes(match[2] ?? ""),
      selfClosing: true,
    };
  },
};

export const AGENT_MARKDOWN_EXTENSIONS = [inlineAgentTag, customEmojiShortcode];
