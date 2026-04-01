import { flushSync } from "svelte";
import { describe, expect, test, vi } from "vitest";
import { splitter } from "$lib/components/tiptap/stateOriginSplitter.svelte";

describe("stateOriginSplitter", () => {
  test("should run the onchange callback when updated by parent", () => {
    const cleanup = $effect.root(() => {
      let value = $state(0);
      const setValue = (newValue: number) => {
        value = newValue;
      };
      const onchange = vi.fn((value: number) => value);
      const { set } = splitter({
        originalGetter: () => value,
        originalSetter: setValue,
        onchange,
      });
      flushSync();
      setValue(1);
      flushSync();
      expect(onchange).toHaveBeenNthCalledWith(1, 0);
      expect(onchange).toHaveBeenNthCalledWith(2, 1);
      expect(value).toBe(1);
    });

    cleanup();
  });

  test("shouldn't run the onchange callback when updated by the splitter", () => {
    const cleanup = $effect.root(() => {
      let value = $state(0);
      const onchange = vi.fn((value: number) => value);
      const { set } = splitter({
        originalGetter: () => value,
        originalSetter: (newValue: number) => (value = newValue),
        onchange,
      });
      flushSync();
      set(1);
      flushSync();
      // once for the initial value
      expect(onchange).toHaveBeenCalledTimes(1);
      expect(value).toBe(1);
    });

    cleanup();
  });
});
