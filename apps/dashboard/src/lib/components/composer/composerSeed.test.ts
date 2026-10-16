import type { TiptapController } from "@reintersect/tiptap-svelte";
import { describe, expect, it, vi } from "vitest";
import { seedComposerContent } from "./composerSeed";

const BLOCK = { type: "integrationBlock", attrs: { blockId: "block-1" } };

const SEED = { type: "doc", content: [BLOCK] };

const controller = (size: number) => {
  const setContent = vi.fn();
  const insertContentAt = vi.fn();
  const content = {
    setContent,
    editor: { commands: { insertContentAt }, state: { doc: { content: { size } } } },
  } as unknown as TiptapController;

  return { content, setContent, insertContentAt };
};

describe("seedComposerContent", () => {
  it("starts a blank composer with the seed", () => {
    const { content, setContent, insertContentAt } = controller(2);

    seedComposerContent({ content, seed: SEED, blank: true });

    expect(setContent).toHaveBeenCalledExactlyOnceWith(SEED);
    expect(insertContentAt).not.toHaveBeenCalled();
  });

  it("adds the seed after what the member already wrote", () => {
    const { content, setContent, insertContentAt } = controller(14);

    seedComposerContent({ content, seed: SEED, blank: false });

    expect(insertContentAt).toHaveBeenCalledExactlyOnceWith(14, [BLOCK]);
    expect(setContent).not.toHaveBeenCalled();
  });
});
