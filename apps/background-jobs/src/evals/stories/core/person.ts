import type { Node } from "@tiptap/pm/model";
import type { PersonEditResult } from "#evals/stories/core/collab";
import { storyTestSchema } from "@reintersect/story-doc/testing";
import {
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Transform } from "@tiptap/pm/transform";
import { Array, Option } from "effect";
import { blockIdOf } from "#evals/stories/core/origins";

const HISTORY_LEAD = /^[A-Z][a-z]{2} \d{1,2}, \d{4}: /;

const PARAGRAPH = "paragraph";

export const topChildren = (doc: Node) =>
  Array.mapAccum(
    doc.children,
    0,
    (offset, node) => [offset + node.nodeSize, { node, pos: offset }] as const,
  )[1];

export const topBlock = (doc: Node, blockId: string) =>
  Array.findFirst(topChildren(doc), ({ node }) => Option.contains(blockIdOf(node), blockId));

export const holdsGatedContent = (node: Node): boolean =>
  node.type.name === STORY_NODE.hiddenInline ||
  node.type.name === STORY_NODE.hiddenBlock ||
  node.type.name === STORY_NODE.privateSection ||
  Array.some(node.marks, (mark) => mark.type.name === STORY_GATE_MARK) ||
  Array.some(node.children, holdsGatedContent);

export interface EditBlockTextOptions {
  readonly blockId: string;
  readonly text: string;
}

export const editBlockText =
  ({ blockId, text }: EditBlockTextOptions) =>
  (doc: Node) =>
    Option.map(
      Option.filter(
        topBlock(doc, blockId),
        ({ node }) => node.type.name === PARAGRAPH && !holdsGatedContent(node),
      ),
      ({ node, pos }): PersonEditResult => {
        const lead = Option.getOrElse(
          Option.map(Option.fromNullable(HISTORY_LEAD.exec(node.textContent)), ([found]) => found),
          () => "",
        );
        const tr = new Transform(doc);

        tr.replaceWith(
          pos + 1,
          pos + 1 + node.content.size,
          storyTestSchema().text(`${lead}${text}`),
        );

        return { doc: tr.doc, edited: [blockId] };
      },
    );

export interface InsertPersonParagraphOptions {
  readonly blockId: string;
  readonly text: string;
}

export const insertPersonParagraph =
  ({ blockId, text }: InsertPersonParagraphOptions) =>
  (doc: Node) =>
    Option.map(
      Array.findFirst(
        topChildren(doc),
        ({ node }) => node.type.name === STORY_NODE.region && node.attrs.kind === "history",
      ),
      ({ pos }): PersonEditResult => {
        const schema = storyTestSchema();
        const tr = new Transform(doc);

        tr.insert(
          pos,
          schema.nodes[PARAGRAPH].create({ [STORY_BLOCK_ID_ATTR]: blockId }, schema.text(text)),
        );

        return { doc: tr.doc, edited: [blockId] };
      },
    );

export const blockJson = (doc: Node, blockId: string) =>
  Option.map(topBlock(doc, blockId), ({ node }) => JSON.stringify(node.toJSON()));

export interface AppendGatedRunOptions {
  readonly blockId: string;
  readonly text: string;
  readonly gate: string;
}

export const appendGatedRun =
  ({ blockId, text, gate }: AppendGatedRunOptions) =>
  (doc: Node) =>
    Option.map(
      Option.filter(topBlock(doc, blockId), ({ node }) => node.type.name === PARAGRAPH),
      ({ node, pos }): PersonEditResult => {
        const schema = storyTestSchema();
        const tr = new Transform(doc);

        tr.insert(
          pos + 1 + node.content.size,
          schema.text(` ${text}`, [schema.marks[STORY_GATE_MARK].create({ gate })]),
        );

        return { doc: tr.doc, edited: [blockId] };
      },
    );

export interface InsertAgentPromptOptions {
  readonly blockId: string;
  readonly instruction: string;
}

export const insertAgentPrompt =
  ({ blockId, instruction }: InsertAgentPromptOptions) =>
  (doc: Node) =>
    Option.map(
      Array.findFirst(
        topChildren(doc),
        ({ node }) => node.type.name === STORY_NODE.region && node.attrs.kind === "history",
      ),
      ({ pos }): PersonEditResult => {
        const schema = storyTestSchema();
        const tr = new Transform(doc);

        tr.insert(
          pos,
          schema.nodes[STORY_NODE.agentPrompt].create(
            { [STORY_BLOCK_ID_ATTR]: blockId, runId: null, askedByMemberId: null, state: "draft" },
            schema.text(instruction),
          ),
        );

        return { doc: tr.doc, edited: [blockId] };
      },
    );

export const gatedChildrenJson = (doc: Node) =>
  JSON.stringify(
    Array.flatMap(topChildren(doc), ({ node }) =>
      Array.filterMap(node.children, (child) =>
        Option.liftPredicate(
          { blockId: Option.getOrNull(blockIdOf(node)), child: child.toJSON() },
          () => holdsGatedContent(child),
        ),
      ),
    ),
  );
