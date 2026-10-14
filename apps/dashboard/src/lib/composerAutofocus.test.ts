import { afterEach, describe, expect, it, vi } from "vitest";
import { activationModality, shouldAutofocusComposer } from "$lib/composerAutofocus";

afterEach(() => {
  vi.unstubAllGlobals();
});

const stubPointer = (fine: boolean) =>
  vi.stubGlobal("window", {
    matchMedia: (query: string) => ({ matches: query === "(pointer: fine)" && fine }),
  });

describe("shouldAutofocusComposer", () => {
  it("focuses the composer with a mouse or trackpad", () => {
    stubPointer(true);

    expect(shouldAutofocusComposer()).toBe(true);
  });

  it("never focuses it on a touch or coarse pointer", () => {
    stubPointer(false);

    expect(shouldAutofocusComposer()).toBe(false);
  });
});

describe("activationModality", () => {
  it("reads a click with a pointer press as pointer", () => {
    expect(activationModality({ type: "click", detail: 1 } as MouseEvent)).toBe("pointer");
  });

  it("reads a click fired by Enter or Space as keyboard", () => {
    expect(activationModality({ type: "click", detail: 0 } as MouseEvent)).toBe("keyboard");
  });

  it("reads key events as keyboard", () => {
    expect(activationModality({ type: "keydown", detail: 0 } as KeyboardEvent)).toBe("keyboard");
  });
});
