import { describe, expect, it } from "vitest";
import { SharedDraft } from "./sharedDraft.svelte";

describe("SharedDraft", () => {
  it("holds an optimistic value until the tree revision changes", () => {
    const block = { revision: 3 };
    const draft = new SharedDraft<boolean>(() => block.revision);

    draft.set(true);
    expect(draft.current).toBe(true);

    block.revision = 4;
    expect(draft.current).toBeUndefined();

    draft.set(false);
    expect(draft.current).toBe(false);
  });

  it("keeps a null choice apart from no draft and drops the draft on clear", () => {
    const draft = new SharedDraft<string | null>(() => 1);

    expect(draft.current).toBeUndefined();

    draft.set(null);
    expect(draft.current).toBeNull();

    draft.clear();
    expect(draft.current).toBeUndefined();
  });

  it("holds nothing while there is no block to stamp the draft with", () => {
    const draft = new SharedDraft<ReadonlyArray<string>>(() => undefined);

    draft.set(["high"]);
    expect(draft.current).toBeUndefined();
  });
});
