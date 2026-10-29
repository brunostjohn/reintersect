import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { Schema } from "@tiptap/pm/model";

const storySchema = getSchema(getBaseExtensions({ type: "story" }));

const codeDropsGate = new Schema({
  topNode: storySchema.spec.topNode,
  nodes: storySchema.spec.nodes,
  marks: storySchema.spec.marks.update("code", {
    ...storySchema.spec.marks.get("code"),
    excludes: "_",
  }),
});

export const storyTestSchema = () => storySchema;

export const codeDropsGateSchema = () => codeDropsGate;
