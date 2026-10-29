import type { JSONContent } from "@tiptap/core";
import type { ExternalReferenceAttrs } from "#isomorphic/externalReference/attrs.ts";
import type { ReferenceNodeOccurrence } from "#isomorphic/externalReference/types.ts";
import { Array, Option, pipe, Schema } from "effect";
import { AGENT_BLOCK } from "#isomorphic/agentBlock/attrs.ts";
import { customEmojiAttrsOption } from "#isomorphic/customEmoji/attrs.ts";
import { ExternalReferenceAttrsSchema } from "#isomorphic/externalReference/attrs.ts";
import { INTEGRATION_BLOCK } from "#isomorphic/integrationBlock/attrs.ts";
import { mentionAttrsOption } from "#isomorphic/mention/attrs.ts";
import { hasIncompletePoll } from "#isomorphic/poll/content.ts";
import { isQuoteNode } from "#isomorphic/quote/attrs.ts";
import { isCallQuoteNode } from "#isomorphic/quote/call.ts";
import { STORY_GATE_MARK, STORY_NODE } from "#isomorphic/story/attrs.ts";
import { VOICE_MEMO, voiceMemoAttrsOption } from "#isomorphic/voiceMemo/attrs.ts";
import { isPlaceholderContentNode, isPotentiallyEmptyContentNode } from "./contentSemantics.ts";

const isEmptyBlock = (block: JSONContent) => {
  if (!isPotentiallyEmptyContentNode(block.type)) return false;

  if (
    !block.content?.length ||
    (block.type === "text" && (!block.text || block.text.trim().length === 0))
  ) {
    return true;
  }

  return block.content.every(
    (content) =>
      content.type === "hardBreak" ||
      (content.type === "text" && (!content.text || content.text.trim().length === 0)),
  );
};

export const isEmptyContent = (content: JSONContent | null | undefined) => {
  if (!content?.content?.length) return true;
  return content.content.every(
    (block) => isEmptyBlock(block) || (isQuoteNode(block) && !isCallQuoteNode(block)),
  );
};

const trimContentArray = (contentArray: JSONContent[]) => {
  if (!contentArray.length) return contentArray;

  let startIndex = 0;
  while (startIndex < contentArray.length && isEmptyBlock(contentArray[startIndex])) {
    startIndex += 1;
  }

  let endIndex = contentArray.length - 1;
  while (endIndex > startIndex && isEmptyBlock(contentArray[endIndex])) {
    endIndex -= 1;
  }

  return contentArray.slice(startIndex, endIndex + 1);
};

const trimBlockStart = (block: JSONContent) => {
  if (block.type !== "paragraph" || !block.content?.length) {
    return block;
  }

  while (true) {
    if (block.content.at(0)?.type === "hardBreak") {
      block.content.shift();
    } else if (block.content.at(0)?.type === "text") {
      block.content[0].text = block.content[0].text?.trimStart();
      if (block.content[0].text?.length) {
        break;
      }

      block.content.shift();
    } else {
      break;
    }
  }

  return block;
};

const trimBlockEnd = (block: JSONContent) => {
  if (block.type !== "paragraph" || !block.content?.length) {
    return block;
  }

  while (block.content.at(-1)?.type === "hardBreak" || block.content.at(-1)?.text?.trim() === "") {
    block.content.pop();
  }

  const lastContent = block.content.at(-1);
  if (lastContent?.type === "text") {
    lastContent.text = lastContent.text?.trimEnd();
  }

  return block;
};

const cloneBlock = (block: JSONContent): JSONContent =>
  block.content ? { ...block, content: block.content.map((node) => ({ ...node })) } : { ...block };

export const trimJsonContent = (content: JSONContent) => {
  if (!content.content) return content;

  const trimmedContent = trimContentArray(content.content.map(cloneBlock));

  if (trimmedContent.length) {
    trimmedContent[0] = trimBlockStart(trimmedContent[0]);
  }

  if (trimmedContent.at(-1)) {
    trimmedContent[trimmedContent.length - 1] = trimBlockEnd(trimmedContent.at(-1)!);

    if (isEmptyBlock(trimmedContent.at(-1)!)) {
      trimmedContent.pop();
    }
  }

  return {
    ...content,
    content: trimmedContent,
  };
};

export const takeTopLevelBlocks = (content: JSONContent | null | undefined, max: number) => {
  if (!content?.content || content.content.length <= max) return content;

  return { ...content, content: content.content.slice(0, max) };
};

const INTERACTIVE_NODES = [
  "image",
  "codeBlock",
  "file",
  "mention",
  "externalReference",
  "customEmoji",
  "quote",
  "referenceBlock",
  AGENT_BLOCK,
  INTEGRATION_BLOCK,
  "poll",
  "video",
  "videoMoment",
  STORY_NODE.title,
  STORY_NODE.region,
  STORY_NODE.privateSection,
  STORY_NODE.hiddenBlock,
  STORY_NODE.hiddenInline,
  STORY_NODE.agentPrompt,
  STORY_NODE.live,
  STORY_NODE.messageRun,
  STORY_NODE.chart,
] as const;
const INTERACTIVE_MARKS = ["provenance", STORY_GATE_MARK] as const;

export const hasNode = (
  content: JSONContent | null | undefined,
  type: string | readonly string[],
): boolean => {
  if (!content?.content) return false;

  const types = Array.ensure(type);

  for (const node of content.content) {
    if (node.type && types.includes(node.type)) return true;
    if (hasNode(node, types)) return true;
  }

  return false;
};

const interactiveNodeCache = new WeakMap<JSONContent, boolean>();

export const hasInteractiveNode = (content: JSONContent | null | undefined) => {
  if (!content) return false;

  const cached = interactiveNodeCache.get(content);
  if (cached !== undefined) return cached;

  const result = hasNode(content, INTERACTIVE_NODES) || hasMarks(content, INTERACTIVE_MARKS);
  interactiveNodeCache.set(content, result);

  return result;
};

export const hasPlaceholderNode = (content: JSONContent | null | undefined): boolean =>
  content?.content?.some(
    (node) => isPlaceholderContentNode(node.type) || hasPlaceholderNode(node),
  ) ?? false;

export const hasMarks = (
  content: JSONContent | null | undefined,
  marksToCheck: readonly string[],
): boolean => {
  if (!content?.content) return false;

  for (const node of content.content) {
    if (hasMarks(node, marksToCheck)) return true;
    if (node.marks?.some((mark) => marksToCheck.includes(mark.type))) return true;
  }

  return false;
};

export const stripMarks = (content: JSONContent, marksToStrip: readonly string[]) => {
  const node: JSONContent = { ...content };

  if (node.content?.length) {
    node.content = node.content.map((child) => stripMarks(child, marksToStrip));
  }

  if (node.marks?.length) {
    const filtered = node.marks.filter((mark) => !marksToStrip.includes(mark.type));
    if (filtered.length) {
      node.marks = filtered;
    } else {
      delete node.marks;
    }
  }

  return node;
};

export const getMatchingNodes = (
  node: JSONContent | null | undefined,
  type: string | readonly string[],
): JSONContent[] => {
  if (!node) return [];

  const types = Array.ensure(type);
  const nodes = node.content?.flatMap((child) => getMatchingNodes(child, types)) ?? [];

  if (node.type && types.includes(node.type)) {
    nodes.push(node);
  }

  return nodes;
};

export const getAuthoredNodes = (
  node: JSONContent | null | undefined,
  type: string | readonly string[],
): JSONContent[] => {
  if (!node || isQuoteNode(node)) return [];

  const types = Array.ensure(type);
  const nested = Array.flatMap(node.content ?? [], (child) => getAuthoredNodes(child, types));

  return node.type && types.includes(node.type) ? [...nested, node] : nested;
};

export const UPLOAD_NODE_TYPES = ["file", "image", "video", VOICE_MEMO] as const;

export const getUploadAssetIds = (content: JSONContent | null | undefined) =>
  Array.filterMap(getMatchingNodes(content, UPLOAD_NODE_TYPES), (node) =>
    Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs?.id),
  );

export const getVoiceMemoNodes = (...contents: ReadonlyArray<JSONContent | null | undefined>) =>
  contents.flatMap((content) =>
    Array.filterMap(getMatchingNodes(content, VOICE_MEMO), (node) =>
      voiceMemoAttrsOption(node.attrs),
    ),
  );

export const getMentionedPersonIds = (
  ...contents: (JSONContent | null | undefined)[]
): string[] => [
  ...new Set(
    contents.flatMap((content) =>
      Array.filterMap(getAuthoredNodes(content, "mention"), (node) =>
        pipe(
          mentionAttrsOption(node.attrs),
          Option.filter((attrs) => attrs.itemType === "person"),
          Option.map((attrs) => attrs.id),
        ),
      ),
    ),
  ),
];

export const getMentionedPostIds = (...contents: (JSONContent | null | undefined)[]): string[] => [
  ...new Set(
    contents.flatMap((content) =>
      Array.filterMap(getAuthoredNodes(content, "mention"), (node) =>
        pipe(
          mentionAttrsOption(node.attrs),
          Option.filter((attrs) => attrs.itemType === "post"),
          Option.map((attrs) => attrs.id),
        ),
      ),
    ),
  ),
];

export const getMentionedAgentConversations = (...contents: (JSONContent | null | undefined)[]) =>
  Array.dedupeWith(
    contents.flatMap((content) =>
      Array.filterMap(getAuthoredNodes(content, "mention"), (node) =>
        pipe(
          mentionAttrsOption(node.attrs),
          Option.filter((attrs) => attrs.itemType === "agentConversation"),
          Option.map((attrs) => ({ id: attrs.id, title: attrs.text ?? attrs.id })),
        ),
      ),
    ),
    (left, right) => left.id === right.id,
  );

export const getLinkHrefs = (...contents: (JSONContent | null | undefined)[]): string[] =>
  Array.dedupe(
    contents.flatMap((content) =>
      getAuthoredNodes(content, "text").flatMap((node) =>
        Array.filterMap(node.marks ?? [], (mark) =>
          mark.type === "link" && typeof mark.attrs?.href === "string"
            ? Option.some(mark.attrs?.href)
            : Option.none(),
        ),
      ),
    ),
  );

const REFERENCE_NODE_TYPES = ["externalReference", "referenceBlock"] as const;

export const getExternalReferenceAttrs = (
  ...contents: (JSONContent | null | undefined)[]
): ExternalReferenceAttrs[] =>
  Array.dedupeWith(
    contents.flatMap((content) =>
      Array.filterMap(getAuthoredNodes(content, REFERENCE_NODE_TYPES), (node) =>
        Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(node.attrs),
      ),
    ),
    (left, right) => left.url === right.url,
  );

export const getCustomEmojiAttrs = (
  ...contents: ReadonlyArray<JSONContent | null | undefined>
): ReadonlyArray<{ id: string; name: string }> =>
  Array.dedupeWith(
    contents.flatMap((content) =>
      Array.filterMap(getAuthoredNodes(content, "customEmoji"), (node) =>
        customEmojiAttrsOption(node.attrs),
      ),
    ),
    (left, right) => left.id === right.id,
  );

export const getReferenceNodes = (
  ...contents: (JSONContent | null | undefined)[]
): ReadonlyArray<ReferenceNodeOccurrence> =>
  contents.flatMap((content) =>
    Array.filterMap(getMatchingNodes(content, REFERENCE_NODE_TYPES), (node) =>
      pipe(
        Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(node.attrs),
        Option.map((attrs) => ({
          provider: attrs.provider,
          identifier: attrs.identifier,
          url: attrs.url,
          title: attrs.title,
          form: node.type === "referenceBlock" ? ("block" as const) : ("chip" as const),
        })),
      ),
    ),
  );

const PROSE_TEXTBLOCK_TYPES = ["paragraph", "heading", "codeBlock"] as const;

const isBareLinkText = (node: JSONContent) =>
  (node.marks ?? []).some((mark) => mark.type === "link" && mark.attrs?.href === node.text);

export const proseText = (...contents: (JSONContent | null | undefined)[]) =>
  contents
    .flatMap((content) => getMatchingNodes(content, PROSE_TEXTBLOCK_TYPES))
    .map((textblock) =>
      getMatchingNodes(textblock, "text")
        .filter((node) => !isBareLinkText(node))
        .map((node) => node.text ?? "")
        .join(""),
    )
    .join("\n");

export const getContentStatus = (content: JSONContent | null | undefined) => {
  const isEmpty = isEmptyContent(content);
  const hasPlaceholder = hasPlaceholderNode(content);
  const hasInteractive = hasInteractiveNode(content);
  const ready = !(isEmpty || hasPlaceholder || hasIncompletePoll(content));

  return { isEmpty, hasPlaceholder, hasInteractive, ready };
};

export const buildDocFromText = (text: string): JSONContent => ({
  type: "doc",
  content: text
    .split("\n")
    .map(
      (line): JSONContent =>
        line.length
          ? { content: [{ text: line, type: "text" }], type: "paragraph" }
          : { type: "paragraph" },
    ),
});
