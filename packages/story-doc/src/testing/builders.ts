import type { StoryGate } from "@reintersect/effect/schema";
import type { Signature } from "#types";
import {
  STORY_GATE_MARK,
  STORY_NODE,
  type StoryMarkJson,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Hash, Order, pipe } from "effect";
import { ANCHOR_ID_LENGTH } from "#constants";
import { storyTestSchema } from "./schema.ts";

interface PrivateSectionOptions {
  readonly blockId: string | null;
  readonly gate: StoryGate;
}

export const BOLD: StoryMarkJson = { type: "bold" };

export const CODE: StoryMarkJson = { type: "code" };

export const gateMark = (gate: StoryGate): StoryMarkJson => ({
  type: STORY_GATE_MARK,
  attrs: { gate },
});

export const text = (value: string, ...marks: ReadonlyArray<StoryMarkJson>): StoryNodeJson => ({
  type: "text",
  text: value,
  marks,
});

export const gated = (value: string, gate: StoryGate) => text(value, gateMark(gate));

export const storyTitle = (value: string): StoryNodeJson => ({
  type: STORY_NODE.title,
  attrs: { emoji: null },
  content: value === "" ? [] : [text(value)],
});

export const paragraph = (
  blockId: string | null,
  ...content: ReadonlyArray<StoryNodeJson>
): StoryNodeJson => ({ type: "paragraph", attrs: { blockId }, content });

export const listItem = (
  blockId: string | null,
  ...content: ReadonlyArray<StoryNodeJson>
): StoryNodeJson => ({ type: "listItem", attrs: { blockId }, content });

export const bulletList = (
  blockId: string | null,
  ...items: ReadonlyArray<StoryNodeJson>
): StoryNodeJson => ({ type: "bulletList", attrs: { blockId }, content: items });

export const privateSection = (
  { blockId, gate }: PrivateSectionOptions,
  ...content: ReadonlyArray<StoryNodeJson>
): StoryNodeJson => ({ type: STORY_NODE.privateSection, attrs: { blockId, gate }, content });

export const storyDocJson = (
  title: string,
  ...blocks: ReadonlyArray<StoryNodeJson>
): StoryNodeJson => ({ type: "doc", content: [storyTitle(title), ...blocks] });

export const storyDoc = (title: string, ...blocks: ReadonlyArray<StoryNodeJson>) =>
  storyTestSchema().nodeFromJSON(storyDocJson(title, ...blocks));

export const testSignature = (...gates: ReadonlyArray<StoryGate>) => ({
  gates: new Set(gates),
  sigHash: pipe(gates, Array.sort(Order.string), Array.join("|"), (joined) => `sig:${joined}`),
});

export const testAnchorId = (sigHash: string) => (regionKey: string) =>
  pipe(
    ["a", "b", "c"],
    Array.map((salt) =>
      Math.abs(Hash.string(`${salt}\n${sigHash}\n${regionKey}`))
        .toString(36)
        .padStart(8, "0"),
    ),
    Array.join(""),
    (digest) => digest.slice(0, ANCHOR_ID_LENGTH),
  );

export const testProjectOptions = (signature: Signature) => ({
  schema: storyTestSchema(),
  signature,
  anchorId: testAnchorId(signature.sigHash),
});
