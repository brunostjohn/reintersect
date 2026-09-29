import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  isPlaceholderContentNode,
  isPollComplete,
  isPotentiallyEmptyContentNode,
  isQuoteNode,
} from "@reintersect/tiptap/isomorphic";

// Doc-traversal twin of the JSONContent helpers in #isomorphic/contentHelpers.ts. Selectors run on
// every coalesced transaction, so they read `editor.state.doc` directly instead of paying for a
// getJSON() round-trip. Keep the semantics in lockstep with isEmptyContent/hasPlaceholderNode;
// docStatus.test.ts asserts parity.
const isEmptyTextNode = (node: ProseMirrorNode) => !node.text || node.text.trim().length === 0;

const isEmptyBlockNode = (block: ProseMirrorNode): boolean => {
  if (!isPotentiallyEmptyContentNode(block.type.name)) return false;
  if (block.type.name === "hardBreak") return true;
  if (block.isText) return isEmptyTextNode(block);
  return block.children.every(
    (child) => child.type.name === "hardBreak" || (child.isText && isEmptyTextNode(child)),
  );
};

const isQuoteBlockNode = (block: ProseMirrorNode) => isQuoteNode({ type: block.type.name });

export const isDocEmpty = (doc: ProseMirrorNode): boolean =>
  doc.children.every((block) => isEmptyBlockNode(block) || isQuoteBlockNode(block));

const docPollNodes = (node: ProseMirrorNode): readonly ProseMirrorNode[] => {
  if (isQuoteBlockNode(node)) return [];
  if (node.type.name === "poll") return [node];
  return node.children.flatMap(docPollNodes);
};

const docHasPlaceholder = (node: ProseMirrorNode): boolean =>
  isPlaceholderContentNode(node.type.name) || node.children.some(docHasPlaceholder);

/** Doc-traversal counterpart of getContentStatus for reactive selectors and submit gates. */
export const getDocStatus = (doc: ProseMirrorNode) => {
  const isEmpty = isDocEmpty(doc);
  const hasPlaceholder = docHasPlaceholder(doc);
  const polls = docPollNodes(doc);
  const hasIncompletePoll =
    polls.some((poll) => !isPollComplete(poll.attrs)) ||
    new Set(polls.map((poll) => poll.attrs.id)).size !== polls.length;
  const ready = !(isEmpty || hasPlaceholder || hasIncompletePoll);

  return { hasPlaceholder, isEmpty, ready };
};
