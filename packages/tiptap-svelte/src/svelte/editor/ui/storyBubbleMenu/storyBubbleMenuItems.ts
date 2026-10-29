import type { StoryGate } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import type { StoryEditorAdapter } from "#svelte/nodes/story/types.ts";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, pipe } from "effect";
import {
  gateOfMarks,
  privateSectionGate,
} from "#svelte/editor/editorExtensions/story/gateContext.svelte.ts";
import { storyPassageAnchorFromSelection } from "#svelte/textReactions/passageAnchor.ts";
import { narrowTarget } from "./narrowTarget.ts";

interface StoryBubbleMenuItemsOptions {
  readonly state: EditorState;
  readonly adapter: StoryEditorAdapter | undefined;
  readonly mutationsEnabled: boolean;
}

const MENULESS_NODES: ReadonlyArray<string> = [STORY_NODE.title, STORY_NODE.agentPrompt];

const nodesInSelection = ({ doc, selection: { from, to } }: EditorState) => {
  const nodes: Node[] = [];

  doc.nodesBetween(from, to, (node) => {
    nodes.push(node);
  });

  return nodes;
};

const innermostGate = (section: Option.Option<StoryGate>, mark: Option.Option<StoryGate>) =>
  Option.match(mark, {
    onNone: () => Option.some(Option.getOrNull(section)),
    onSome: (markGate) =>
      Option.liftPredicate(markGate, () =>
        Option.match(section, { onNone: () => true, onSome: (gate) => gate === markGate }),
      ),
  });

const textGates = ({ doc, selection: { from, to } }: EditorState) => {
  const gates: Option.Option<StoryGate | null>[] = [];

  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return;

    gates.push(innermostGate(privateSectionGate(doc.resolve(pos)), gateOfMarks(node.marks)));
  });

  return gates;
};

export const storyBubbleMenuShows = (state: EditorState) =>
  !Array.some(nodesInSelection(state), (node) => Array.contains(MENULESS_NODES, node.type.name));

export const selectionGate = (state: EditorState) =>
  pipe(
    Option.all(textGates(state)),
    Option.map(Array.dedupe),
    Option.filter((gates) => gates.length === 1),
    Option.flatMap(Array.head),
  );

export const passageTarget = (state: EditorState) =>
  Option.all({
    anchor: storyPassageAnchorFromSelection({ state, selection: state.selection }),
    gate: selectionGate(state),
  });

export const storyBubbleMenuItems = ({
  state,
  adapter,
  mutationsEnabled,
}: StoryBubbleMenuItemsOptions) => {
  const passage = Option.isSome(passageTarget(state));

  return {
    react: passage && adapter?.react !== undefined,
    steer: passage && adapter?.steer !== undefined,
    makePrivate:
      mutationsEnabled &&
      adapter?.narrowGate !== undefined &&
      adapter.useGateChoices !== undefined &&
      Option.isSome(narrowTarget(state)),
  };
};
