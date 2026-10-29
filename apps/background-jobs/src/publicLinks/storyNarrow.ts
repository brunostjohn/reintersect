import type { StoryReadResult } from "@reintersect/story-doc";
import type { JSONContent } from "@tiptap/core";
import type { StoredStoryBlock, StoredStoryPayload } from "#publicLinks/storyPayload";
import {
  MessageRunAttrsSchema,
  STORY_BLOCK_ID_ATTR,
  type StoryNodeJson,
  StoryNodeJsonSchema,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, HashMap, HashSet, Match, Option, pipe, Schema } from "effect";
import { narrowTextblock } from "#publicLinks/storyNarrowText";

type ProseBlock = Extract<StoredStoryBlock, { readonly _tag: "prose" }>;

type RunBlock = Extract<StoredStoryBlock, { readonly _tag: "messageRun" }>;

interface UngatedView {
  readonly topLevel: HashSet.HashSet<string>;
  readonly blocks: HashMap.HashMap<string, StoryNodeJson>;
}

const TEXTBLOCK_TYPES: ReadonlySet<string> = new Set(["paragraph", "heading", "codeBlock"]);

const KEPT_CELL_TYPES: ReadonlySet<string> = new Set(["tableCell", "tableHeader"]);

const EMPTY_PARAGRAPH: StoryNodeJson = { type: "paragraph" };

const sameNode = Schema.equivalence(StoryNodeJsonSchema);

const blockIdOf = (node: StoryNodeJson) =>
  Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs?.[STORY_BLOCK_ID_ATTR]);

const descendantsOf = (node: StoryNodeJson): ReadonlyArray<StoryNodeJson> => [
  node,
  ...Array.flatMap(node.content ?? [], descendantsOf),
];

const ungatedViewOf = ({ doc }: StoryReadResult): UngatedView => ({
  topLevel: HashSet.fromIterable(Array.filterMap(doc.content ?? [], blockIdOf)),
  blocks: HashMap.fromIterable(
    Array.flatMap(descendantsOf(doc), (node) =>
      Array.map(Option.toArray(blockIdOf(node)), (blockId) => [blockId, node] as const),
    ),
  ),
});

const toJsonContent = (node: StoryNodeJson): JSONContent => ({
  type: node.type,
  ...(node.attrs === undefined ? {} : { attrs: { ...node.attrs } }),
  ...(node.marks === undefined ? {} : { marks: Array.map(node.marks, (mark) => ({ ...mark })) }),
  ...(node.content === undefined ? {} : { content: Array.map(node.content, toJsonContent) }),
  ...(node.text === undefined ? {} : { text: node.text }),
});

const narrowChildren = (node: StoryNodeJson, view: UngatedView): Option.Option<StoryNodeJson> => {
  if (node.content === undefined || TEXTBLOCK_TYPES.has(node.type)) return Option.some(node);

  const children = Array.filterMap(node.content, (child) => narrowNode(child, view));

  if (Array.isNonEmptyReadonlyArray(node.content) && children.length === 0) {
    return KEPT_CELL_TYPES.has(node.type)
      ? Option.some({ ...node, content: [EMPTY_PARAGRAPH] })
      : Option.none();
  }

  return Option.some({ ...node, content: children });
};

const narrowNode = (node: StoryNodeJson, view: UngatedView): Option.Option<StoryNodeJson> =>
  Option.match(blockIdOf(node), {
    onNone: () => narrowChildren(node, view),
    onSome: (blockId) =>
      Option.flatMap(HashMap.get(view.blocks, blockId), (visible) =>
        TEXTBLOCK_TYPES.has(node.type)
          ? narrowTextblock({ frozen: node, visible })
          : narrowChildren(node, view),
      ),
  });

const narrowProse = (prose: ProseBlock, view: UngatedView) =>
  Option.flatMap(Schema.decodeUnknownOption(StoryNodeJsonSchema)(prose.content), (doc) =>
    Option.map(
      narrowNode(doc, view),
      (narrowed): StoredStoryBlock =>
        sameNode(doc, narrowed) ? prose : { ...prose, content: toJsonContent(narrowed) },
    ),
  );

const narrowRun = (run: RunBlock, view: UngatedView) =>
  pipe(
    HashMap.get(view.blocks, run.id),
    Option.flatMap(({ attrs }) => Schema.decodeUnknownOption(MessageRunAttrsSchema)(attrs)),
    Option.flatMap(({ messageIds }) => {
      const messages = Array.filter(run.messages, ({ id }) => Array.contains(messageIds, id));

      if (messages.length === run.messages.length) return Option.some<StoredStoryBlock>(run);

      return Option.map(
        Option.liftPredicate(messages, Array.isNonEmptyReadonlyArray),
        (shown): StoredStoryBlock => ({ ...run, messages: shown }),
      );
    }),
  );

const narrowBlock = (block: StoredStoryBlock, view: UngatedView) =>
  Option.flatMap(
    Option.liftPredicate(block, ({ id }) => HashSet.has(view.topLevel, id)),
    (shown) =>
      Match.value(shown).pipe(
        Match.withReturnType<Option.Option<StoredStoryBlock>>(),
        Match.tag("prose", (prose) => narrowProse(prose, view)),
        Match.tag("messageRun", (run) => narrowRun(run, view)),
        Match.orElse((other) => Option.some(other)),
      ),
  );

export const narrowStoredStory = (payload: StoredStoryPayload, ungated: StoryReadResult) => {
  const view = ungatedViewOf(ungated);
  const narrowed = Array.map(payload.blocks, (block) => narrowBlock(block, view));
  const changed = Array.some(
    Array.zip(payload.blocks, narrowed),
    ([before, after]) => !Option.exists(after, (kept) => kept === before),
  );

  return Option.liftPredicate(
    { ...payload, blocks: Array.getSomes(narrowed) } satisfies StoredStoryPayload,
    () => changed,
  );
};
