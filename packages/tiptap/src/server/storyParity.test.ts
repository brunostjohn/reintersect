import type { Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import { getSchema } from "@tiptap/core";
import { Array, Order, Record } from "effect";
import { describe, expect, it } from "vitest";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { STORY_GATE_MARK, STORY_NODE_TYPES } from "#isomorphic/story/attrs.ts";
import { STORY_CODE_EXCLUDES } from "#isomorphic/story/starterKit.ts";
import { getServerExtensions } from "./extensions";

const base = getSchema(getBaseExtensions({ type: "story" }));
const server = getSchema(getServerExtensions({ type: "story" }));

const sortedKeys = (record: Record.ReadonlyRecord<string, unknown>) =>
  Array.sort(Record.keys(record), Order.string);

const nodeShapes = (schema: ProseMirrorSchema) =>
  Record.map(schema.nodes, ({ spec }) => ({
    attrs: sortedKeys(spec.attrs ?? {}),
    content: spec.content,
    group: spec.group,
  }));

const markAttrs = (schema: ProseMirrorSchema) =>
  Record.map(schema.marks, ({ spec }) => sortedKeys(spec.attrs ?? {}));

describe("story schema parity between the base and server registries", () => {
  it("registers every story node and the gate mark on the server", () => {
    expect(Array.filter(STORY_NODE_TYPES, (name) => server.nodes[name] === undefined)).toEqual([]);
    expect(server.marks[STORY_GATE_MARK]).toBeDefined();
  });

  it("defines the same node and mark names", () => {
    expect(sortedKeys(server.nodes)).toEqual(sortedKeys(base.nodes));
    expect(sortedKeys(server.marks)).toEqual(sortedKeys(base.marks));
  });

  it("gives every node the same attr keys, content and group", () => {
    expect(server.topNodeType.spec.content).toBe(base.topNodeType.spec.content);
    expect(nodeShapes(server)).toEqual(nodeShapes(base));
  });

  it("gives every mark the same attr keys", () => {
    expect(markAttrs(server)).toEqual(markAttrs(base));
  });

  it.each([
    ["base", base],
    ["server", server],
  ])("ranks the gate mark first so one gate wraps a whole private run (%s)", (_, schema) => {
    expect(Record.keys(schema.marks)[0]).toBe(STORY_GATE_MARK);
  });

  it.each([
    ["base", base],
    ["server", server],
  ])("lets inline code carry the gate mark and still exclude the rest (%s)", (_, schema) => {
    const { code, bold, link } = schema.marks;
    const gate = schema.marks[STORY_GATE_MARK];

    expect(code.excludes(gate)).toBe(false);
    expect(gate.excludes(code)).toBe(false);
    expect(code.excludes(bold)).toBe(true);
    expect(code.excludes(link)).toBe(true);
    expect(code.spec.excludes).toBe(STORY_CODE_EXCLUDES);
  });
});
