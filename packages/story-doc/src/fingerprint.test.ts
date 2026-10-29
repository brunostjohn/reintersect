import { describe, expect, it } from "@effect/vitest";
import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { Schema } from "@tiptap/pm/model";
import { schemaFingerprint } from "./fingerprint.ts";

const buildStorySchema = () => getSchema(getBaseExtensions({ type: "story" }));

const withParagraphAttr = (schema: Schema) => {
  const paragraph = schema.spec.nodes.get("paragraph");

  return new Schema({
    topNode: schema.spec.topNode,
    nodes: schema.spec.nodes.update("paragraph", {
      ...paragraph,
      attrs: { ...paragraph?.attrs, color: { default: null } },
    }),
    marks: schema.spec.marks,
  });
};

describe("schemaFingerprint", () => {
  it("hashes two separately built story schemas the same", () => {
    expect(schemaFingerprint(buildStorySchema())).toBe(schemaFingerprint(buildStorySchema()));
  });

  it("changes when a node gains an attr", () => {
    const schema = buildStorySchema();

    expect(schemaFingerprint(withParagraphAttr(schema))).not.toBe(schemaFingerprint(schema));
  });

  it("differs from a non-story schema", () => {
    expect(schemaFingerprint(getSchema(getBaseExtensions({ type: "posts" })))).not.toBe(
      schemaFingerprint(buildStorySchema()),
    );
  });
});
