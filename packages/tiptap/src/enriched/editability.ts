import type { JSONContent } from "@tiptap/core";
import { emojiNameToNativeStrict } from "#isomorphic/emoji.ts";
import {
  MOBILE_SUPPORTED_MARK_TYPES,
  MOBILE_SUPPORTED_NODE_TYPES,
  SUPPORTED_HEADING_LEVELS,
} from "./constants";

export type MobileEditabilityReason =
  | { readonly _tag: "nestedList" }
  | { readonly _tag: "multiBlockListItem" }
  | { readonly _tag: "blockquoteNonParagraphChild" }
  | { readonly _tag: "horizontalRule" }
  | { readonly _tag: "orderedListStart" }
  | { readonly _tag: "inlineImage" }
  | { readonly _tag: "inlineFile" }
  | { readonly _tag: "placeholderNode" }
  | { readonly _tag: "unsupportedHeadingLevel"; readonly level: number }
  | { readonly _tag: "unknownEmoji"; readonly name: string }
  | { readonly _tag: "unknownNode"; readonly nodeType: string }
  | { readonly _tag: "unknownMark"; readonly markType: string };

export type MobileEditability =
  | {
      readonly editable: true;
      readonly body: JSONContent;
      readonly trailingAttachments: readonly JSONContent[];
    }
  | { readonly editable: false; readonly reasons: readonly MobileEditabilityReason[] };

export interface SplitTrailingAttachmentsResult {
  readonly body: JSONContent;
  readonly trailingAttachments: readonly JSONContent[];
}

const isAttachmentBlock = (node: JSONContent) => node.type === "image" || node.type === "file";

export const splitTrailingAttachments = (content: JSONContent): SplitTrailingAttachmentsResult => {
  const blocks = content.content ?? [];
  const splitAt = blocks.reduce(
    (lastBodyEnd, block, index) => (isAttachmentBlock(block) ? lastBodyEnd : index + 1),
    0,
  );

  return {
    body: { ...content, content: blocks.slice(0, splitAt) },
    trailingAttachments: blocks.slice(splitAt),
  };
};

const SUPPORTED_NODE_TYPES: ReadonlySet<string> = new Set(MOBILE_SUPPORTED_NODE_TYPES);
const SUPPORTED_MARK_TYPES: ReadonlySet<string> = new Set(MOBILE_SUPPORTED_MARK_TYPES);
const PLACEHOLDER_NODE_TYPES: ReadonlySet<string> = new Set([
  "imagePlaceholder",
  "filePlaceholder",
]);

interface WalkContext {
  readonly insideListItem: boolean;
}

const collectNodeReasons = (
  node: JSONContent,
  context: WalkContext,
  reasons: MobileEditabilityReason[],
): void => {
  const type = node.type ?? "";

  for (const mark of node.marks ?? []) {
    if (!SUPPORTED_MARK_TYPES.has(mark.type)) {
      reasons.push({ _tag: "unknownMark", markType: mark.type });
    }
  }

  if (type === "image") {
    reasons.push({ _tag: "inlineImage" });
  } else if (type === "file") {
    reasons.push({ _tag: "inlineFile" });
  } else if (PLACEHOLDER_NODE_TYPES.has(type)) {
    reasons.push({ _tag: "placeholderNode" });
  } else if (type === "horizontalRule") {
    reasons.push({ _tag: "horizontalRule" });
  } else if (!SUPPORTED_NODE_TYPES.has(type)) {
    reasons.push({ _tag: "unknownNode", nodeType: type });
    return;
  }

  if (type === "heading") {
    const level = node.attrs?.level;
    if (!SUPPORTED_HEADING_LEVELS.includes(level)) {
      reasons.push({ _tag: "unsupportedHeadingLevel", level: Number(level) });
    }
  }
  if (type === "orderedList") {
    const start = node.attrs?.start;
    if (start != null && start !== 1) {
      reasons.push({ _tag: "orderedListStart" });
    }
  }
  if (type === "emoji") {
    const name = typeof node.attrs?.name === "string" ? node.attrs.name : "";
    if (emojiNameToNativeStrict(name) === undefined) {
      reasons.push({ _tag: "unknownEmoji", name });
    }
  }
  if ((type === "bulletList" || type === "orderedList") && context.insideListItem) {
    reasons.push({ _tag: "nestedList" });
  }
  if (type === "blockquote") {
    for (const child of node.content ?? []) {
      if (child.type !== "paragraph") {
        reasons.push({ _tag: "blockquoteNonParagraphChild" });
      }
    }
  }
  if (type === "listItem") {
    const children = node.content ?? [];
    const nonListExtras = children
      .slice(1)
      .some((child) => child.type !== "bulletList" && child.type !== "orderedList");
    if (children.length && children[0].type !== "paragraph") {
      reasons.push({ _tag: "multiBlockListItem" });
    } else if (nonListExtras) {
      reasons.push({ _tag: "multiBlockListItem" });
    }
  }

  const childContext: WalkContext = {
    insideListItem: context.insideListItem || type === "listItem",
  };
  for (const child of node.content ?? []) {
    collectNodeReasons(child, childContext, reasons);
  }
};

const dedupeReasons = (reasons: readonly MobileEditabilityReason[]): MobileEditabilityReason[] => {
  const seen = new Set<string>();
  return reasons.filter((reason) => {
    const key = JSON.stringify(reason);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const analyzeMobileEditability = (content: JSONContent): MobileEditability => {
  if (content.type !== "doc") {
    return { editable: false, reasons: [{ _tag: "unknownNode", nodeType: content.type ?? "" }] };
  }

  const { body, trailingAttachments } = splitTrailingAttachments(content);
  const reasons: MobileEditabilityReason[] = [];
  for (const block of body.content ?? []) {
    collectNodeReasons(block, { insideListItem: false }, reasons);
  }

  if (reasons.length) {
    return { editable: false, reasons: dedupeReasons(reasons) };
  }
  return { body, editable: true, trailingAttachments };
};
