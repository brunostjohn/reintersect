// @vitest-environment jsdom

import type { Extensions } from "@tiptap/core";
import type { MarkType, NodeType } from "@tiptap/pm/model";
import { getBaseExtensions, STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { Array, Order, Record } from "effect";
import { describe, expect, it, vi } from "vitest";
import { getReadOnlyPresetExtensions } from "#svelte/readOnlyPresets/presets.ts";
import { getPresetExtensions } from "./presets";

vi.mock("@reintersect/ui", () => ({}));
vi.mock("@reintersect/ui/video-player", () => ({
  findActiveCue: vi.fn(),
  loadMediaElements: vi.fn(async () => undefined),
  probeVideoFile: vi.fn(),
  VideoController: class MockVideoController {},
  VideoPauseOverlay: vi.fn(),
  VideoReactionMarkers: vi.fn(),
  VideoSurface: vi.fn(),
  VideoTranscriptPanel: vi.fn(),
}));

const attrKeys = (attrs: object | undefined) => Array.sort(Object.keys(attrs ?? {}), Order.string);

const nodeShape = (type: NodeType) => ({
  group: type.spec.group ?? null,
  content: type.spec.content ?? null,
  marks: type.spec.marks ?? null,
  inline: type.isInline,
  attrs: attrKeys(type.spec.attrs),
});

const markShape = (type: MarkType) => ({
  group: type.spec.group ?? null,
  excludes: type.spec.excludes ?? null,
  inclusive: type.spec.inclusive ?? null,
  attrs: attrKeys(type.spec.attrs),
});

const schemaShape = (extensions: Extensions) => {
  const schema = getSchema(extensions);

  return {
    topNode: schema.topNodeType.name,
    nodes: Record.map(schema.nodes, nodeShape),
    marks: Record.map(schema.marks, markShape),
  };
};

const BASE_SHAPE = schemaShape(getBaseExtensions({ type: "story" }));

describe("story schema parity", () => {
  it.each([{}, { editable: false }])(
    "matches the base story schema in the editor (%o)",
    (config) => {
      expect(schemaShape(getPresetExtensions("story", new Map(), config))).toEqual(BASE_SHAPE);
    },
  );

  it("matches the base story schema in the read-only first paint", () => {
    expect(schemaShape(getReadOnlyPresetExtensions("story", { editable: false }))).toEqual(
      BASE_SHAPE,
    );
  });

  it.each([
    ["base", () => getBaseExtensions({ type: "story" })],
    ["editor", () => getPresetExtensions("story", new Map(), {})],
    ["read-only editor", () => getPresetExtensions("story", new Map(), { editable: false })],
    ["read-only first paint", () => getReadOnlyPresetExtensions("story", { editable: false })],
  ])("ranks the gate mark first in the %s schema so one gate wraps a whole run", (_, build) => {
    expect(Record.keys(getSchema(build()).marks)[0]).toBe(STORY_GATE_MARK);
  });

  it("carries a block id on every block the lens anchors to", () => {
    const { nodes } = BASE_SHAPE;

    expect(nodes.paragraph?.attrs).toContain("blockId");
    expect(nodes.privateSection?.attrs).toEqual(["blockId", "gate"]);
    expect(nodes.hiddenInline?.attrs).toEqual(["id"]);
  });
});
