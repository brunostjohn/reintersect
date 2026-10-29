// @vitest-environment jsdom

import type { PresetConfig, PresetType } from "#svelte/editor/presets/presets.ts";
import {
  documentNode,
  makeIntegrationBlockNode,
  TiptapContentTypeSchema,
} from "@reintersect/tiptap/isomorphic";
import { type Extensions, flattenExtensions, getHTMLFromFragment, getSchema } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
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
  "storyRegionKeymap",
  "storyTitleKeymap",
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

describe("read-only integration blocks", () => {
  const block = makeIntegrationBlockNode({
    blockId: "block_1",
    appId: "app_1",
    blockType: "deploy",
    title: "Deploy web",
    summary: "Ships main to production.",
  });

  it.each(["posts", "comments", "messages"] as const)(
    "renders a stored block in %s as an empty atom",
    (type) => {
      const schema = getSchema(getReadOnlyPresetExtensions(type, { editable: false }));
      const document = Node.fromJSON(schema, documentNode([block]));

      expect(getHTMLFromFragment(document.content, schema)).toBe(
        '<div data-type="integrationBlock" data-block-id="block_1" data-app-id="app_1" data-block-type="deploy" data-title="Deploy web" data-summary="Ships main to production."></div>',
      );
    },
  );

  it.each(["decisions", "resolutionNote", "title", "agentPrompt"] as const)(
    "keeps the block out of %s",
    (type) => {
      expect(
        getSchema(getReadOnlyPresetExtensions(type, {})).nodes.integrationBlock,
      ).toBeUndefined();
    },
  );
});
