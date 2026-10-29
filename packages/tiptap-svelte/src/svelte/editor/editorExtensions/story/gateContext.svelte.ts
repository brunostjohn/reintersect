import type { Editor } from "@tiptap/core";
import type { Mark, ResolvedPos } from "@tiptap/pm/model";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, pipe, Schema } from "effect";
import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";

const decodeGate = Schema.decodeUnknownOption(StoryGateSchema);

export const privateSectionGate = ($pos: ResolvedPos) =>
  pipe(
    Array.makeBy($pos.depth + 1, (index) => $pos.node($pos.depth - index)),
    Array.dropRight(1),
    Array.findFirst((node) =>
      node.type.name === STORY_NODE.privateSection ? decodeGate(node.attrs.gate) : Option.none(),
    ),
  );

export const gateOfMarks = (marks: ReadonlyArray<Mark>) =>
  Array.findFirst(marks, (mark) =>
    mark.type.name === STORY_GATE_MARK ? decodeGate(mark.attrs.gate) : Option.none(),
  );

export const useGateContext = (editor: () => Editor | null) => {
  const gate = editorDerived({
    editor,
    selector: ({ state: { selection, storedMarks } }) =>
      pipe(
        privateSectionGate(selection.$from),
        Option.orElse(() => gateOfMarks(storedMarks ?? selection.$from.marks())),
        Option.getOrNull,
      ),
  });

  return {
    get gate() {
      return gate.current ?? null;
    },
  };
};
