import type { JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { STORY_NODE, STORY_TEXTLESS_NODE_TYPES } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Selection } from "@tiptap/pm/state";
import { Array, Option, pipe } from "effect";

interface StageBlock {
  readonly type: string | undefined;
  readonly kind: unknown;
}

export interface StoryStageBlock {
  readonly node: Node;
  readonly pos: number;
  readonly end: number;
}

export interface StoryStage {
  readonly onstage: ReadonlyArray<StoryStageBlock>;
  readonly offstage: ReadonlyArray<StoryStageBlock>;
  readonly titleEnd: number;
  readonly end: number;
}

const TEXTLESS_NODES: ReadonlyArray<string> = STORY_TEXTLESS_NODE_TYPES;

const isRegion = (block: StageBlock, kind: string) =>
  block.type === STORY_NODE.region && block.kind === kind;

const isLive = (block: StageBlock) => block.type === STORY_NODE.live;

const storyOffstageFlags = (blocks: ReadonlyArray<StageBlock>) => {
  const history = pipe(
    Array.findFirstIndex(blocks, (block) => isRegion(block, "history")),
    Option.getOrElse(() => blocks.length),
  );

  return Array.map(
    blocks,
    (block, index) =>
      index >= history ||
      isLive(block) ||
      (isRegion(block, "now") &&
        Array.every(Array.take(Array.drop(blocks, index + 1), history - index - 1), isLive)),
  );
};

export const storyStage = (doc: Node): StoryStage => {
  const [, placed] = Array.mapAccum(
    doc.children,
    0,
    (pos, node) => [pos + node.nodeSize, { node, pos, end: pos + node.nodeSize }] as const,
  );
  const flags = storyOffstageFlags(
    Array.map(doc.children, (node) => ({ type: node.type.name, kind: node.attrs.kind })),
  );
  const onstage = Array.filter(placed, (_, index) => !flags[index]);

  return {
    onstage,
    offstage: Array.filter(placed, (_, index) => flags[index] === true),
    titleEnd: doc.firstChild?.nodeSize ?? 0,
    end: pipe(Array.last(onstage), Option.match({ onNone: () => 0, onSome: ({ end }) => end })),
  };
};

export const isOffstagePos = (stage: StoryStage, pos: number) =>
  pos > stage.end ||
  Array.some(stage.offstage, (block) => pos > block.pos && pos < block.end) ||
  (Array.some(stage.offstage, (block) => block.end === pos) &&
    Array.some(stage.offstage, (block) => block.pos === pos));

export const isOffstageBlock = (stage: StoryStage, pos: number) =>
  Array.some(stage.offstage, (block) => block.pos === pos);

export const isEmptyParagraph = (node: Node) =>
  node.type.name === "paragraph" && node.content.size === 0;

export const lastOnstageBlock = (stage: StoryStage) =>
  Option.filter(Array.last(stage.onstage), ({ pos }) => pos >= stage.titleEnd);

export const firstBodyText = (doc: Node, stage: StoryStage) =>
  pipe(
    Option.fromNullable(Selection.findFrom(doc.resolve(stage.titleEnd), 1, true)),
    Option.filter(({ from }) => from < stage.end && !isOffstagePos(stage, from)),
  );

export const lastBodyText = (doc: Node, stage: StoryStage) =>
  pipe(
    Option.fromNullable(Selection.findFrom(doc.resolve(stage.end), -1, true)),
    Option.filter(({ to }) => to > stage.titleEnd),
  );

export const isBodyTextblock = (node: Node) =>
  node.isTextblock && !Array.contains(TEXTLESS_NODES, node.type.name);

const holdsText = (node: Node): boolean =>
  node.isText
    ? node.textContent !== ""
    : !Array.contains(TEXTLESS_NODES, node.type.name) && Array.some(node.children, holdsText);

export const storyStageEnd = (stage: StoryStage) => ({
  written: Array.some(stage.onstage, ({ node, pos }) => pos >= stage.titleEnd && holdsText(node)),
  trailingEmpty: Option.exists(lastOnstageBlock(stage), ({ node }) => isEmptyParagraph(node)),
});

const isEmptyParagraphJson = (block: JSONContent) =>
  block.type === "paragraph" && (block.content ?? []).length === 0;

const jsonHoldsText = (block: JSONContent): boolean =>
  block.type === "text"
    ? (block.text ?? "") !== ""
    : !Array.contains(TEXTLESS_NODES, block.type ?? "") &&
      Array.some(block.content ?? [], jsonHoldsText);

export const storyStageContent = (content: JSONContent) => {
  const blocks = content.content ?? [];
  const flags = storyOffstageFlags(
    Array.map(blocks, (block) => ({ type: block.type, kind: block.attrs?.kind })),
  );

  return { ...content, content: Array.filter(blocks, (_, index) => !flags[index]) };
};

export const storyContentEnd = (content: JSONContent) => {
  const body = Array.filter(
    storyStageContent(content).content,
    (block) => block.type !== STORY_NODE.title,
  );

  return {
    written: Array.some(body, jsonHoldsText),
    trailingEmpty: Option.exists(Array.last(body), isEmptyParagraphJson),
  };
};
