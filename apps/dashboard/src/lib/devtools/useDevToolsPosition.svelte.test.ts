import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDevToolsPosition } from "$lib/devtools/useDevToolsPosition.svelte";

const setViewport = ({ width, height }: { width: number; height: number }) => {
  Object.defineProperties(window, {
    innerHeight: { configurable: true, value: height },
    innerWidth: { configurable: true, value: width },
  });
};

const makeTrigger = ({ width = 56, height = 56 } = {}) => {
  const trigger = document.createElement("button");

  vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue({
    bottom: height,
    height,
    left: 0,
    right: width,
    toJSON: () => ({}),
    top: 0,
    width,
    x: 0,
    y: 0,
  });

  return trigger;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(localStorage.getItem).mockImplementation(
    (key) =>
      [...vi.mocked(localStorage.setItem).mock.calls]
        .reverse()
        .find(([storedKey]) => storedKey === key)?.[1] ?? null,
  );
  setViewport({ width: 1440, height: 900 });
});

describe("useDevToolsPosition", () => {
  it("restores the preferred position after a temporary viewport constraint", () => {
    const position = useDevToolsPosition();
    const attachment = position.attach(makeTrigger());

    position.set({ x: 1200, y: 700 });
    expect(position.current).toEqual({ x: 1200, y: 700 });
    const persistedWriteCount = vi.mocked(localStorage.setItem).mock.calls.length;

    setViewport({ width: 800, height: 600 });
    window.dispatchEvent(new Event("resize"));
    expect(position.current).toEqual({ x: 728, y: 528 });
    expect(localStorage.setItem).toHaveBeenCalledTimes(persistedWriteCount);

    setViewport({ width: 1440, height: 900 });
    window.dispatchEvent(new Event("resize"));
    expect(position.current).toEqual({ x: 1200, y: 700 });
    expect(localStorage.setItem).toHaveBeenCalledTimes(persistedWriteCount);

    attachment.destroy();
  });

  it("keeps the default position anchored to the bottom-right corner", () => {
    const position = useDevToolsPosition();
    const attachment = position.attach(makeTrigger());

    expect(position.current).toBeNull();
    expect(position.style).toBe("right: 16px; bottom: 16px;");

    setViewport({ width: 800, height: 600 });
    window.dispatchEvent(new Event("resize"));
    expect(position.current).toBeNull();
    expect(position.style).toBe("right: 16px; bottom: 16px;");

    attachment.destroy();
  });

  it("uses the fallback trigger size while the responsive trigger is hidden", () => {
    const position = useDevToolsPosition();
    const attachment = position.attach(makeTrigger({ width: 0, height: 0 }));

    setViewport({ width: 800, height: 600 });
    position.set({ x: 1200, y: 700 });
    expect(position.current).toEqual({ x: 728, y: 528 });

    attachment.destroy();
  });
});
