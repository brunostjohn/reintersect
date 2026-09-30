// @vitest-environment jsdom

import type { Schema } from "@tiptap/pm/model";
import {
  getBaseExtensions,
  TABLE_NODE_TYPES,
  TiptapContentTypeSchema,
} from "@reintersect/tiptap/isomorphic";
import { getSchema } from "@tiptap/core";
import { describe, expect, it, vi } from "vitest";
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

const tableSpecs = (schema: Schema) =>
  TABLE_NODE_TYPES.flatMap((name) => {
    const spec = schema.nodes[name]?.spec;

    return spec
      ? [
          {
            name,
            content: spec.content,
            group: spec.group,
            tableRole: spec.tableRole,
            isolating: spec.isolating,
            attrs: Object.fromEntries(
              Object.entries(spec.attrs ?? {}).map(([key, attr]) => [key, attr.default]),
            ),
          },
        ]
      : [];
  });

describe("editor presets", () => {
  it.each(TiptapContentTypeSchema.literals)(
    "passes onEmptyEscape through the %s preset",
    (type) => {
      const onEmptyEscape = () => true;
      const contexts = new Map();

      const collapseSelectionExtension = getPresetExtensions(type, contexts, {
        onEmptyEscape,
      }).find(({ name }) => name === "collapseSelectionOnEscape");

      expect(collapseSelectionExtension?.options.onEmptyEscape).toBe(onEmptyEscape);
    },
  );

  it.each(TiptapContentTypeSchema.literals)(
    "matches the base schema's agent block registration in the %s preset",
    (type) => {
      const preset = getSchema(getPresetExtensions(type, new Map(), {}));
      const base = getSchema(getBaseExtensions({ type }));

      expect(preset.nodes.agentBlock !== undefined).toBe(base.nodes.agentBlock !== undefined);
    },
  );

  it.each(TiptapContentTypeSchema.literals)(
    "matches the base schema's table nodes in the %s preset",
    (type) => {
      const preset = getSchema(getPresetExtensions(type, new Map(), {}));
      const base = getSchema(getBaseExtensions({ type }));

      expect(tableSpecs(preset)).toEqual(tableSpecs(base));
    },
  );

  it.each(["posts", "comments"] as const)("registers every table node in the %s preset", (type) => {
    const schema = getSchema(getPresetExtensions(type, new Map(), { allowUploads: false }));

    expect(tableSpecs(schema).map(({ name, content }) => ({ name, content }))).toEqual([
      { name: "table", content: "tableRow+" },
      { name: "tableRow", content: "(tableCell | tableHeader)*" },
      { name: "tableHeader", content: "paragraph+" },
      { name: "tableCell", content: "paragraph+" },
    ]);
  });

  it.each(["messages", "agentPrompt", "decisions", "resolutionNote", "title"] as const)(
    "keeps tables out of the %s preset",
    (type) => {
      const extensions = getPresetExtensions(type, new Map(), {});

      expect(tableSpecs(getSchema(extensions))).toEqual([]);
      expect(extensions.map(({ name }) => name)).not.toContain("tablePaste");
    },
  );

  it("keeps tables out of a comments preset that turns them off", () => {
    const extensions = getPresetExtensions("comments", new Map(), {
      allowUploads: false,
      tables: false,
    });

    expect(tableSpecs(getSchema(extensions))).toEqual([]);
    expect(extensions.map(({ name }) => name)).not.toContain("tablePaste");
  });

  it("registers the agent block in the comments preset without uploads", () => {
    const schema = getSchema(getPresetExtensions("comments", new Map(), { allowUploads: false }));

    expect(schema.nodes.agentBlock).toBeDefined();
  });
});
