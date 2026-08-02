import { describe, expect, it, vi } from "vitest";
import { mergeProps } from "./utils";

describe("mergeProps", () => {
  it("keeps symbol-keyed attachment props from every argument", () => {
    const firstKey = Symbol("first");
    const secondKey = Symbol("second");

    const merged = mergeProps({ [firstKey]: "first" }, { id: "trigger", [secondKey]: "second" });

    expect((merged as Record<symbol, unknown>)[firstKey]).toBe("first");
    expect((merged as Record<symbol, unknown>)[secondKey]).toBe("second");
    expect(merged.id).toBe("trigger");
  });

  it("lets later arguments win for the same symbol key", () => {
    const key = Symbol("shared");

    const merged = mergeProps({ [key]: "earlier" }, { [key]: "later" });

    expect((merged as Record<symbol, unknown>)[key]).toBe("later");
  });

  it("still composes string-keyed event handlers", () => {
    const first = vi.fn();
    const second = vi.fn();

    const merged = mergeProps({ onclick: first }, { onclick: second });
    (merged.onclick as (event: Event) => void)(new Event("click"));

    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });
});
