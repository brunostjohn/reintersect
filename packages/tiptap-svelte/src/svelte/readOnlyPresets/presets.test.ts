// @vitest-environment jsdom

import type { PresetConfig, PresetType } from "#svelte/editor/presets/presets.ts";
import { TiptapContentTypeSchema } from "@reintersect/tiptap/isomorphic";
import { type Extensions, flattenExtensions, getSchema } from "@tiptap/core";
import { describe, expect, it, vi } from "vitest";
import { getPresetExtensions } from "#svelte/editor/presets/presets.ts";
import { getReadOnlyPresetExtensions } from "./presets";

vi.mock("@reintersect/ui", () => ({}));

const schemaShape = (extensions: Extensions) => {
  const { spec } = getSchema(extensions);
  const nodes = spec.nodes.toObject();
  const marks = spec.marks.toObject();

  return JSON.parse(
    JSON.stringify({
      nodeNames: Object.keys(nodes),
      nodes,
      markNames: Object.keys(marks),
      marks,
      topNode: spec.topNode,
    }),
  );
};

const CONFIGS: ReadonlyArray<readonly [PresetType, PresetConfig]> = [
  ...TiptapContentTypeSchema.literals.map((type) => [type, {}] as const),
  ...TiptapContentTypeSchema.literals.map((type) => [type, { editable: false }] as const),
  ["comments", { allowUploads: false }],
  ["comments", { mentions: false }],
  ["comments", { tables: false }],
  ["resolutionNote", { mentions: false }],
];

const EDITOR_ONLY_EXTENSIONS = [
  "SlashCommand",
  "collapseSelectionOnEscape",
  "editorId",
  "editorNav",
  "fileHandler",
  "linkHoverPreview",
  "pasteCallClip",
  "pasteCleanup",
  "pasteExternalReferenceLinks",
  "pasteImageLinks",
  "pasteMentionLinks",
  "pasteReferenceMenu",
  "placeholder",
  "sendBehavior",
  "tableEditing",
  "tablePaste",
];

describe("read-only presets", () => {
  it.each(CONFIGS)("parse stored %s content with the editor schema (%o)", (type, config) => {
    expect(schemaShape(getReadOnlyPresetExtensions(type, config))).toEqual(
      schemaShape(getPresetExtensions(type, new Map(), config)),
    );
  });

  it.each(CONFIGS)("leave editor behaviour out of %s (%o)", (type, config) => {
    const names = flattenExtensions(getReadOnlyPresetExtensions(type, config)).map(
      ({ name }) => name,
    );

    expect(names.filter((name) => EDITOR_ONLY_EXTENSIONS.includes(name))).toEqual([]);
  });
});
