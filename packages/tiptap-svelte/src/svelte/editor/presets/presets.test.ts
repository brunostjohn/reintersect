// @vitest-environment jsdom

import { getBaseExtensions, TiptapContentTypeSchema } from "@reintersect/tiptap/isomorphic";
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

  it("registers the agent block in the comments preset without uploads", () => {
    const schema = getSchema(getPresetExtensions("comments", new Map(), { allowUploads: false }));

    expect(schema.nodes.agentBlock).toBeDefined();
  });
});
