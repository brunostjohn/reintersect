import type { StoryBlockLocation, StoryPassageText } from "@reintersect/tiptap/isomorphic";
import type { StoryPassageAnchor } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type {
  PassageAnchorEntry,
  PassageAnchorsMeta,
  PassageAnchorsModel,
  PassageAnchorsState,
  PassagePlacement,
  TrackedPassage,
} from "./types.ts";
import {
  resolveStoryPassageRange,
  storyBlockId,
  storyBlocksById,
  storyPassageOffset,
  storyPassageSegments,
  storyPassageText,
  type TextRange,
} from "@reintersect/tiptap/isomorphic";
import { storyReactionAnchorKey } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Array, HashMap, HashSet, Option, pipe } from "effect";

export const PASSAGE_ANCHOR_CLASS = "rei-passage-anchor";
export const PASSAGE_ANCHOR_ACTIVE_CLASS = "rei-passage-anchor-active";
export const PASSAGE_ANCHOR_FLASH_CLASS = "rei-passage-anchor-flash";
export const PASSAGE_ANCHOR_KEY_ATTRIBUTE = "data-anchor-key";

export const PASSAGE_ANCHORS_KEY = new PluginKey<PassageAnchorsState>("reiPassageAnchors");

interface ApplyMetaOptions {
  readonly state: PassageAnchorsState;
  readonly meta: PassageAnchorsMeta;
  readonly doc: Node;
}

interface TrackEntriesOptions {
  readonly passages: ReadonlyArray<TrackedPassage>;
  readonly entries: ReadonlyArray<PassageAnchorEntry>;
  readonly doc: Node;
}

interface RemapPlacementOptions {
  readonly anchor: StoryPassageAnchor;
  readonly previous: PassagePlacement;
  readonly block: StoryBlockLocation;
  readonly tr: Transaction;
}

const INITIAL_STATE: PassageAnchorsState = {
  passages: [],
  active: null,
  flashing: HashSet.empty(),
  decorations: DecorationSet.empty,
};

const placedRange = (text: StoryPassageText, range: TextRange) =>
  Array.match(storyPassageSegments(text.spans, range), {
    onEmpty: () => Option.none(),
    onNonEmpty: (segments) => Option.some({ ...range, segments }),
  });

const resolvedRange = (text: StoryPassageText, anchor: StoryPassageAnchor) =>
  Option.flatMap(resolveStoryPassageRange(text, anchor), (range) => placedRange(text, range));

const resolvedPlacement = (block: StoryBlockLocation, anchor: StoryPassageAnchor) => ({
  block,
  range: resolvedRange(storyPassageText(block.node), anchor),
});

const remappedPlacement = ({ anchor, previous, block, tr }: RemapPlacementOptions) => {
  if (block.node === previous.block.node) return { ...previous, block };

  const text = storyPassageText(block.node);
  const mappedOffset = (pos: number, assoc: number) =>
    storyPassageOffset(text.spans, tr.mapping.map(previous.block.pos + pos, assoc) - block.pos);
  const kept = pipe(
    previous.range,
    Option.flatMap(({ start, end, segments }) =>
      Array.findFirst(
        [
          {
            start: mappedOffset(Array.headNonEmpty(segments).from, 1),
            end: mappedOffset(Array.lastNonEmpty(segments).to, -1),
          },
          { start, end },
        ],
        (range) => text.text.slice(range.start, range.end) === anchor.exact,
      ),
    ),
    Option.flatMap((range) => placedRange(text, range)),
  );

  return { block, range: Option.orElse(kept, () => resolvedRange(text, anchor)) };
};

const mappedBlock = ({ anchor, placement }: TrackedPassage, tr: Transaction) =>
  pipe(
    placement,
    Option.map(({ block }) => tr.mapping.mapResult(block.pos, 1)),
    Option.filter(({ deleted }) => !deleted),
    Option.flatMap(({ pos }) =>
      pipe(
        Option.fromNullable(tr.doc.nodeAt(pos)),
        Option.filter((node) => Option.contains(storyBlockId(node), anchor.blockId)),
        Option.map((node) => ({ node, pos })),
      ),
    ),
  );

const blocksWhen = (needed: boolean, doc: Node) =>
  needed ? storyBlocksById(doc) : HashMap.empty<string, StoryBlockLocation>();

const remapPassages = (passages: ReadonlyArray<TrackedPassage>, tr: Transaction) => {
  const mapped = Array.map(passages, (passage) => ({ passage, block: mappedBlock(passage, tr) }));
  const blocks = blocksWhen(
    Array.some(mapped, ({ block }) => Option.isNone(block)),
    tr.doc,
  );

  return Array.map(mapped, ({ passage, block }) => ({
    ...passage,
    placement: pipe(
      Option.orElse(block, () => HashMap.get(blocks, passage.anchor.blockId)),
      Option.map((located) =>
        Option.match(passage.placement, {
          onNone: () => resolvedPlacement(located, passage.anchor),
          onSome: (previous) =>
            remappedPlacement({ anchor: passage.anchor, previous, block: located, tr }),
        }),
      ),
    ),
  }));
};

const trackedKey = ({ key, anchor }: PassageAnchorEntry) =>
  `${key}\n${storyReactionAnchorKey(anchor)}`;

const trackEntries = ({ passages, entries, doc }: TrackEntriesOptions) => {
  const tracked = HashMap.fromIterable(
    Array.map(passages, (passage) => [trackedKey(passage), passage] as const),
  );
  const unique = Array.dedupeWith(entries, (a, b) => trackedKey(a) === trackedKey(b));
  const blocks = blocksWhen(
    Array.some(unique, (entry) => !HashMap.has(tracked, trackedKey(entry))),
    doc,
  );

  return Array.map(unique, (entry) =>
    Option.getOrElse(HashMap.get(tracked, trackedKey(entry)), () => ({
      ...entry,
      placement: Option.map(HashMap.get(blocks, entry.anchor.blockId), (block) =>
        resolvedPlacement(block, entry.anchor),
      ),
    })),
  );
};

const applyMeta = ({ state, meta, doc }: ApplyMetaOptions) => ({
  ...state,
  passages: Option.match(Option.fromNullable(meta.entries), {
    onNone: () => state.passages,
    onSome: (entries) => trackEntries({ passages: state.passages, entries, doc }),
  }),
  active: meta.active === undefined ? state.active : meta.active,
  flashing: Option.match(Option.fromNullable(meta.flashing), {
    onNone: () => state.flashing,
    onSome: (keys) => HashSet.fromIterable(keys),
  }),
});

const passageClass = (model: PassageAnchorsModel, key: string) =>
  [
    PASSAGE_ANCHOR_CLASS,
    ...(key === model.active ? [PASSAGE_ANCHOR_ACTIVE_CLASS] : []),
    ...(HashSet.has(model.flashing, key) ? [PASSAGE_ANCHOR_FLASH_CLASS] : []),
  ].join(" ");

export const placedPassages = (model: PassageAnchorsModel) =>
  Array.filterMap(model.passages, ({ key, placement }) =>
    Option.flatMap(placement, ({ block, range }) =>
      Option.map(range, ({ segments }) => ({
        key,
        segments: Array.map(segments, ({ from, to }) => ({
          from: block.pos + from,
          to: block.pos + to,
        })),
      })),
    ),
  );

const decorationsFor = (doc: Node, model: PassageAnchorsModel) =>
  DecorationSet.create(
    doc,
    Array.flatMap(placedPassages(model), ({ key, segments }) =>
      Array.map(segments, ({ from, to }) =>
        Decoration.inline(from, to, {
          nodeName: "span",
          class: passageClass(model, key),
          [PASSAGE_ANCHOR_KEY_ATTRIBUTE]: key,
        }),
      ),
    ),
  );

const applyTransaction = (tr: Transaction, value: PassageAnchorsState) => {
  const meta: PassageAnchorsMeta | undefined = tr.getMeta(PASSAGE_ANCHORS_KEY);
  const remapped =
    tr.docChanged && value.passages.length > 0
      ? { ...value, passages: remapPassages(value.passages, tr) }
      : value;
  const next = meta === undefined ? remapped : applyMeta({ state: remapped, meta, doc: tr.doc });

  return next === value ? value : { ...next, decorations: decorationsFor(tr.doc, next) };
};

export const PassageAnchors = Extension.create({
  name: "passageAnchors",

  addProseMirrorPlugins() {
    return [
      new Plugin<PassageAnchorsState>({
        key: PASSAGE_ANCHORS_KEY,
        state: { init: () => INITIAL_STATE, apply: applyTransaction },
        props: { decorations: (state) => PASSAGE_ANCHORS_KEY.getState(state)?.decorations },
      }),
    ];
  },
});
