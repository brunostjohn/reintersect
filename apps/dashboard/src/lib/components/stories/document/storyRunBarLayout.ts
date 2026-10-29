import type { Editor } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import type { StoryRunBarView } from "./runBarState";
import { storyBlockId, storyBlocksById } from "@reintersect/tiptap/isomorphic";
import { Array, HashMap, Option, pipe } from "effect";

export interface StoryRunBarPosition {
  readonly top: number;
  readonly left: number;
}

interface StoryRunBarPositionsOptions {
  readonly editor: Editor;
  readonly layer: HTMLElement;
  readonly views: ReadonlyArray<StoryRunBarView>;
}

export const storyCaretBlockIds = ($from: ResolvedPos) =>
  Array.filterMap(
    Array.makeBy($from.depth, (index) => $from.node(index + 1)),
    storyBlockId,
  );

const blockElement = (editor: Editor, pos: number) =>
  pipe(
    Option.fromNullable(editor.view.nodeDOM(pos)),
    Option.filter((node): node is HTMLElement => node instanceof HTMLElement),
  );

export const storyRunBarPositions = ({ editor, layer, views }: StoryRunBarPositionsOptions) => {
  const blocks = storyBlocksById(editor.state.doc);
  const origin = layer.getBoundingClientRect();

  return new Map(
    Array.filterMap(views, ({ runId, blockId }) =>
      pipe(
        HashMap.get(blocks, blockId),
        Option.flatMap(({ pos }) => blockElement(editor, pos)),
        Option.map((element) => {
          const rect = element.getBoundingClientRect();

          return [runId, { top: rect.top - origin.top, left: rect.right - origin.left }] as const;
        }),
      ),
    ),
  );
};
