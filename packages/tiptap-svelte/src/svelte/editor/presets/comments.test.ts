// @vitest-environment jsdom

import { getSchema } from "@tiptap/core";
import { DOMParser } from "@tiptap/pm/model";
import { expect, it, vi } from "vitest";
import { getDocStatus } from "#svelte/editor/docStatus.ts";
import { getResolutionNotePreset } from "./comments";

vi.mock("@reintersect/ui", () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
}));

it("keeps note media URLs as text without registering media or upload nodes", () => {
  const schema = getSchema(getResolutionNotePreset({ contexts: new Map() }));
  expect(schema.nodes.mention).toBeDefined();
  expect(schema.nodes.externalReference).toBeDefined();
  expect(schema.marks.link).toBeDefined();
  expect(schema.marks.bold).toBeDefined();
  for (const name of ["image", "file", "mediaPlaceholder", "imagePlaceholder", "filePlaceholder"])
    expect(schema.nodes[name]).toBeUndefined();

  const pasted = document.createElement("div");
  pasted.innerHTML = '<span data-media-placeholder="">https://example.com/image.gif</span>';
  const doc = DOMParser.fromSchema(schema).parse(pasted);
  expect(doc.textContent).toBe("https://example.com/image.gif");
  expect(getDocStatus(doc).ready).toBe(true);
});
