import type { EditorState, Selection } from "@tiptap/pm/state";
import {
  passageGateRunAround,
  storyBlockId,
  storyPassageAnchor,
  storyPassageOffset,
  storyPassageText,
  TEXT_ANCHOR_EXACT_MAX_LENGTH,
} from "@reintersect/tiptap/isomorphic";
import { Option, pipe } from "effect";

interface StoryPassageAnchorFromSelectionOptions {
  readonly state: EditorState;
  readonly selection: Selection;
}

const selectedTextblock = ({ state, selection }: StoryPassageAnchorFromSelectionOptions) =>
  pipe(
    Option.liftPredicate(selection, ({ empty, to }) => !empty && to <= state.doc.content.size),
    Option.map(({ from, to }) => ({ $from: state.doc.resolve(from), $to: state.doc.resolve(to) })),
    Option.filter(({ $from, $to }) => $from.sameParent($to) && $from.parent.isTextblock),
  );

export const storyPassageAnchorFromSelection = (options: StoryPassageAnchorFromSelectionOptions) =>
  Option.flatMap(selectedTextblock(options), ({ $from, $to }) => {
    const blockPos = $from.before();
    const text = storyPassageText($from.parent);
    const range = {
      start: storyPassageOffset(text.spans, $from.pos - blockPos),
      end: storyPassageOffset(text.spans, $to.pos - blockPos),
    };

    return pipe(
      Option.all({
        blockId: storyBlockId($from.parent),
        run: passageGateRunAround(text.spans, range),
      }),
      Option.filter(() => range.end - range.start <= TEXT_ANCHOR_EXACT_MAX_LENGTH),
      Option.map(({ blockId, run }) =>
        storyPassageAnchor({ blockId, text: text.text, run, range }),
      ),
    );
  });
