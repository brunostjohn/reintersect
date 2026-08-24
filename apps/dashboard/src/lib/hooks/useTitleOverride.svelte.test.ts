import { afterEach, describe, expect, it } from "vitest";
import { useTitleOverride } from "./useTitleOverride.svelte";

const MAX_TITLE_LENGTH = 100;
const TITLE_SUFFIX = " | Reintersect";

const titleStore = useTitleOverride();

afterEach(() => {
  titleStore.title = null;
});

describe("useTitleOverride", () => {
  it("leaves a title at the limit untouched", () => {
    const exact = `${"a".repeat(MAX_TITLE_LENGTH - TITLE_SUFFIX.length)}${TITLE_SUFFIX}`;

    titleStore.title = exact;

    expect(titleStore.title).toBe(exact);
  });

  it("truncates an over-long title to the limit with an ellipsis", () => {
    titleStore.title = `${"a".repeat(MAX_TITLE_LENGTH + 50)}${TITLE_SUFFIX}`;

    expect(titleStore.title).toHaveLength(MAX_TITLE_LENGTH);
    expect(titleStore.title?.endsWith(`…${TITLE_SUFFIX}`)).toBe(true);
  });

  it("trims trailing whitespace before the ellipsis and preserves the product suffix", () => {
    titleStore.title = `${"a".repeat(MAX_TITLE_LENGTH - TITLE_SUFFIX.length - 2)}     tail${TITLE_SUFFIX}`;

    expect(titleStore.title).toBe(
      `${"a".repeat(MAX_TITLE_LENGTH - TITLE_SUFFIX.length - 2)}…${TITLE_SUFFIX}`,
    );
  });

  it("keeps null assignable so consumers can reset the override", () => {
    titleStore.title = "Something | Reintersect";
    titleStore.title = null;

    expect(titleStore.title).toBeNull();
    expect(titleStore.hasTitle).toBe(false);
  });
});
