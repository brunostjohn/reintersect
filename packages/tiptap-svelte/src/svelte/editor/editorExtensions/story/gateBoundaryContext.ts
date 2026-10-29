import type { Mark, Node } from "@tiptap/pm/model";
import type { DocRange } from "./types";
import { m } from "@reintersect/copy/messages";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Equal, Option } from "effect";
import { toast } from "svelte-sonner";

export const SECTION_GATE_ATTR = "gate";

const PRIVATE_TEXT_TOAST_ID = "story-private-text-stays";

export const isSection = (node: Node) => node.type.name === STORY_NODE.privateSection;

export const isGateMark = (mark: Mark) => mark.type.name === STORY_GATE_MARK;

export const sectionContext = (node: Node) => Option.some(String(node.attrs[SECTION_GATE_ATTR]));

export const contextAt = (doc: Node, pos: number) => {
  const $pos = doc.resolve(pos);

  return $pos.depth > 0 && isSection($pos.node(1))
    ? sectionContext($pos.node(1))
    : Option.none<string>();
};

export const crossesBoundary = (doc: Node, { from, to }: DocRange) =>
  !Equal.equals(contextAt(doc, from), contextAt(doc, to));

export const notifyPrivateTextStays = () => {
  toast.error(m.editor_stories_private_text_stays(), { id: PRIVATE_TEXT_TOAST_ID });
};
