import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import type { StoryStage } from "#svelte/nodes/story/storyStage.ts";
import type { Direction } from "./types";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { AllSelection, NodeSelection, Selection, TextSelection } from "@tiptap/pm/state";
import { Array, Option, pipe } from "effect";
import { isOffstageBlock, isOffstagePos } from "#svelte/nodes/story/storyStage.ts";

interface OnstageSearch {
  readonly state: EditorState;
  readonly stage: StoryStage;
  readonly pos: number;
  readonly dir: Direction;
}

const towards = (from: number, to: number): Direction => (to > from ? 1 : -1);

const onstageText = ({ state, stage, pos, dir }: OnstageSearch) =>
  pipe(
    Option.fromNullable(Selection.findFrom(state.doc.resolve(pos), dir, true)),
    Option.filter((found) => found.to <= stage.end && !isOffstagePos(stage, found.from)),
  );

export const nearestOnstage = (search: OnstageSearch) => {
  const start = { ...search, pos: Math.min(search.pos, search.stage.end) };

  return pipe(
    onstageText(start),
    Option.orElse(() => onstageText({ ...start, dir: start.dir > 0 ? -1 : 1 })),
  );
};

const clampedEnd = (search: OnstageSearch) =>
  isOffstagePos(search.stage, search.pos)
    ? pipe(
        nearestOnstage(search),
        Option.map(({ head }) => head),
      )
    : Option.some(search.pos);

export const onstageSelection = (state: EditorState, stage: StoryStage, previousHead: number) => {
  const { selection, doc } = state;

  if (selection instanceof AllSelection) return Option.none();
  if (selection instanceof NodeSelection) {
    return isOffstageBlock(stage, selection.from) || selection.from >= stage.end
      ? nearestOnstage({
          state,
          stage,
          pos: selection.from,
          dir: towards(previousHead, selection.from),
        })
      : Option.none();
  }
  if (!(isOffstagePos(stage, selection.head) || isOffstagePos(stage, selection.anchor))) {
    return Option.none();
  }
  if (selection.empty) {
    return nearestOnstage({
      state,
      stage,
      pos: selection.head,
      dir: towards(previousHead, selection.head),
    });
  }

  return Option.map(
    Option.all({
      anchor: clampedEnd({
        state,
        stage,
        pos: selection.anchor,
        dir: towards(selection.anchor, selection.head),
      }),
      head: clampedEnd({
        state,
        stage,
        pos: selection.head,
        dir: towards(selection.head, selection.anchor),
      }),
    }),
    ({ anchor, head }): Selection => TextSelection.between(doc.resolve(anchor), doc.resolve(head)),
  );
};

const offstageCounts = (doc: Node) => {
  const blocks = doc.children;
  const history = Array.findFirstIndex(
    blocks,
    (node) => node.type.name === STORY_NODE.region && node.attrs.kind === "history",
  );

  return {
    live: Array.filter(blocks, (node) => node.type.name === STORY_NODE.live).length,
    trailing: Option.match(history, { onNone: () => 0, onSome: (index) => blocks.length - index }),
  };
};

export const keepsOffstage = (before: Node, after: Node) => {
  const kept = offstageCounts(before);
  const next = offstageCounts(after);

  return next.live >= kept.live && next.trailing === kept.trailing;
};
