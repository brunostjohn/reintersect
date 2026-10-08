export const MENTION_TAG = "mention";
export const CODE_BLOCK_TAG = "codeblock";

export const MENTION_ATTR_TEXT = "text";
export const MENTION_ATTR_INDICATOR = "indicator";
export const MENTION_INDICATOR = "@";

export const MENTION_ATTR_ID = "data-id";
export const MENTION_ATTR_ITEM_TYPE = "data-mention-type";
export const MENTION_ATTR_EMOJI = "data-mention-emoji";
export const MENTION_ATTR_CONTEXT_LABEL = "data-mention-context";

export const MENTION_NATIVE_REPARSED_ATTRS: Readonly<Record<string, string>> = {
  context: MENTION_ATTR_CONTEXT_LABEL,
  emoji: MENTION_ATTR_EMOJI,
  id: MENTION_ATTR_ID,
  type: MENTION_ATTR_ITEM_TYPE,
};

export const MOBILE_SUPPORTED_NODE_TYPES = [
  "doc",
  "paragraph",
  "text",
  "hardBreak",
  "heading",
  "blockquote",
  "bulletList",
  "orderedList",
  "listItem",
  "codeBlock",
  "emoji",
  "mention",
] as const;

export const MOBILE_SUPPORTED_MARK_TYPES = [
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "link",
] as const;

export type MobileSupportedNodeType = (typeof MOBILE_SUPPORTED_NODE_TYPES)[number];
export type MobileSupportedMarkType = (typeof MOBILE_SUPPORTED_MARK_TYPES)[number];

export const CANONICAL_MARK_ORDER = [
  "link",
  "code",
  "bold",
  "italic",
  "underline",
  "strike",
] as const satisfies readonly MobileSupportedMarkType[];

export const MARK_TAGS: Record<Exclude<MobileSupportedMarkType, "link">, string> = {
  bold: "b",
  italic: "i",
  underline: "u",
  strike: "s",
  code: "code",
};

export const SUPPORTED_HEADING_LEVELS = [1, 2, 3] as const;

export const DEFAULT_CODE_BLOCK_LANGUAGE = "typescript";

export const LINK_DEFAULT_TARGET = "_blank";
export const LINK_DEFAULT_REL = "noopener noreferrer nofollow";
