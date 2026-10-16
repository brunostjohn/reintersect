// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { getCommentsPreset } from "./comments";
import { getDecisionsPreset } from "./decisions";
import { getMessagesPreset } from "./messages";
import { getPostsPreset } from "./posts";

const uiStubs = vi.hoisted(() => {
  const create = async () => {
    const { blockUiStub } = await import("#svelte/nodes/referenceBlock/__test__/blockUiStub.ts");

    return blockUiStub();
  };
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui", () => uiStubs());
vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn, mergeProps } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn, mergeProps };
});
vi.mock("@reintersect/ui/clipboard", async (importOriginal) => {
  const { copyTextToClipboard } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), copyTextToClipboard };
});
vi.mock("@reintersect/ui/relativeAge", async (importOriginal) => {
  const { relativeAge } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), relativeAge };
});
vi.mock("@reintersect/ui/attachments", async (importOriginal) => {
  const { syncShimmerPhase } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), syncShimmerPhase };
});
vi.mock("@reintersect/ui/isMobile", async (importOriginal) => {
  const { useIsPhone } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useIsPhone };
});
vi.mock("@reintersect/ui/useTimestamp", async (importOriginal) => {
  const { useTimestamp } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), useTimestamp };
});
vi.mock("@reintersect/ui/components/BlobatarAvatar", async () => ({
  default: (await uiStubs()).BlobatarAvatar,
}));
vi.mock("@reintersect/ui/components/Button", async () => ({ default: (await uiStubs()).Button }));
vi.mock("@reintersect/ui/components/FacehashAvatar", async () => ({
  default: (await uiStubs()).FacehashAvatar,
}));
vi.mock("@reintersect/ui/components/Skeleton", async () => ({
  default: (await uiStubs()).Skeleton,
}));
vi.mock("@reintersect/ui/components/Drawer", async () => (await uiStubs()).Drawer);
vi.mock(
  "@reintersect/ui/components/DropdownContextMenu",
  async () => (await uiStubs()).DropdownContextMenu,
);
vi.mock("@reintersect/ui/components/Popover", async () => (await uiStubs()).Popover);

const POSTS_ONLY_EXTENSIONS = new Set([
  "referenceBlock",
  "pasteReferenceMenu",
  "poll",
  "integrationBlock",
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
    ["messages", getMessagesPreset],
  ] as const)("registers the reference block and paste menu in %s", (_name, preset) => {
    const extensions = preset({ contexts: new Map() });
    const names = namesOf(extensions);
    const urlLinks = extensions.find(({ name }) => name === "pasteExternalReferenceLinks");

    expect(names).toContain("referenceBlock");
    expect(names).toContain("pasteReferenceMenu");
    expect(names).toContain("pasteCallClip");
    expect(names).toContain("linkHoverPreview");
    expect(urlLinks?.options.urls).toBe(false);
  });

  it("puts the paste menu ahead of the chat send keys in messages", () => {
    const extensions = getMessagesPreset({ contexts: new Map(), sendSurface: "circleChat" });
    const priorityOf = (name: string) =>
      extensions.find((extension) => extension.name === name)?.config.priority ?? 100;

    expect(priorityOf("pasteReferenceMenu")).toBeGreaterThan(priorityOf("sendBehavior"));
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
