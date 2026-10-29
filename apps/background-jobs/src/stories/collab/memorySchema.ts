import type { StoryGate } from "@reintersect/effect/schema";
import { ANCHOR_ID_LENGTH, type Signature } from "@reintersect/story-doc";
import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { Array, Hash, Order, pipe } from "effect";

const MEMORY_STORY_SCHEMA = getSchema(getBaseExtensions({ type: "story" }));

const ANCHOR_SALTS = ["a", "b", "c"];

export const memoryStorySchema = () => MEMORY_STORY_SCHEMA;

export const memorySignature = (gates: ReadonlyArray<StoryGate>) => ({
  gates: new Set(gates),
  sigHash: pipe(gates, Array.sort(Order.string), Array.join("|"), (joined) => `sig:${joined}`),
});

const memoryAnchorId = (sigHash: string) => (regionKey: string) =>
  pipe(
    ANCHOR_SALTS,
    Array.map((salt) =>
      Math.abs(Hash.string(`${salt}\n${sigHash}\n${regionKey}`))
        .toString(36)
        .padStart(8, "0"),
    ),
    Array.join(""),
    (digest) => digest.slice(0, ANCHOR_ID_LENGTH),
  );

export const memoryProjectOptions = (signature: Signature) => ({
  schema: MEMORY_STORY_SCHEMA,
  signature,
  anchorId: memoryAnchorId(signature.sigHash),
});
