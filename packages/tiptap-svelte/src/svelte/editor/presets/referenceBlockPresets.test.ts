// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { getCommentsPreset } from "./comments";
import { getDecisionsPreset } from "./decisions";
import { getPostsPreset } from "./posts";

vi.mock("@reintersect/ui", async () => {
  const { blockUiStub } = await import("#svelte/nodes/referenceBlock/__test__/blockUiStub.ts");

  return blockUiStub();
});

const POSTS_ONLY_EXTENSIONS = new Set([
  "referenceBlock",
  "pasteReferenceMenu",
  "poll",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
  "tableEditing",
  "tablePaste",
]);

const namesOf = (extensions: ReturnType<typeof getPostsPreset>) =>
  extensions.map((extension) => extension.name);

describe("reference block presets", () => {
  it.each([
    ["posts", getPostsPreset],
    ["comments", getCommentsPreset],
  ] as const)("registers the reference block and paste menu in %s", (_name, preset) => {
    const names = namesOf(preset({ contexts: new Map() }));

    expect(names).toContain("referenceBlock");
    expect(names).toContain("pasteReferenceMenu");
    expect(names).toContain("pasteCallClip");
  });

  it("keeps decisions on chips only", () => {
    const names = namesOf(getDecisionsPreset({ contexts: new Map() }));

    expect(names).toContain("externalReference");
    expect(names).toContain("pasteCallClip");
    expect(names).not.toContain("referenceBlock");
    expect(names).not.toContain("pasteReferenceMenu");
    expect(names).not.toContain("table");
  });

  it("keeps every other posts extension in decisions", () => {
    const posts = namesOf(getPostsPreset({ contexts: new Map(), editable: false }));
    const decisions = namesOf(getDecisionsPreset({ contexts: new Map() }));

    expect(decisions).toEqual(
      expect.arrayContaining(posts.filter((name) => !POSTS_ONLY_EXTENSIONS.has(name))),
    );
  });
});
