import { MENTION_INDICATOR } from "./constants";

const UNPREFIXED_MENTION_TYPES = new Set(["circle", "post"]);

const prefixed = (itemType: string | null | undefined) =>
  !(typeof itemType === "string" && UNPREFIXED_MENTION_TYPES.has(itemType));

export const mentionEditorText = (text: string, itemType: string | null | undefined) =>
  text.length > 0 && prefixed(itemType) ? `${MENTION_INDICATOR}${text}` : text;

export const mentionStoredText = (text: string | null, itemType: string | null) =>
  text !== null && prefixed(itemType) && text.startsWith(MENTION_INDICATOR)
    ? text.slice(MENTION_INDICATOR.length)
    : text;
