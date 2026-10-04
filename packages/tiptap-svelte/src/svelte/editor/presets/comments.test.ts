// @vitest-environment jsdom

import { getSchema } from "@tiptap/core";
import { DOMParser } from "@tiptap/pm/model";
import { describe, expect, it, vi } from "vitest";
import { getDocStatus } from "#svelte/editor/docStatus.ts";
import { getCommentsPreset, getResolutionNotePreset } from "./comments";

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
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

describe("comments without uploads", () => {
  it("supports remote images and pending media without enabling file uploads", () => {
    const extensions = getCommentsPreset({ allowUploads: false, contexts: new Map() });
    const schema = getSchema(extensions);
    const pending = schema.nodes.doc.create(
      null,
      schema.nodes.mediaPlaceholder.create({
        url: "https://example.com/image.gif",
      }),
    );
    const resolved = schema.nodes.doc.create(
      null,
      schema.nodes.image.create({
        src: "https://example.com/image.gif",
      }),
    );

    expect(getDocStatus(pending).ready).toBe(false);
    expect(getDocStatus(resolved).ready).toBe(true);
    expect(schema.nodes.imagePlaceholder).toBeUndefined();
    expect(schema.nodes.filePlaceholder).toBeUndefined();
    expect(extensions.some((extension) => extension.name === "fileHandler")).toBe(false);
  });
});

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
