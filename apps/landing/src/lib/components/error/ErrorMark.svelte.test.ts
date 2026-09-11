import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ErrorMark from "./ErrorMark.svelte";
import { SCATTER_SCENE } from "./scatter";

const sculpture = vi.hoisted(() => ({
  create: vi.fn(),
  assemble: vi.fn(),
  setSuspended: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock("$lib/components/homepage/closing-sculpture", () => ({
  createClosingSculpture: sculpture.create,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ErrorMark", () => {
  it("holds the sculpture scattered and assembles it when asked", async () => {
    sculpture.create.mockImplementation(() => ({
      assemble: sculpture.assemble,
      setSuspended: sculpture.setSuspended,
      destroy: sculpture.destroy,
    }));

    const view = render(ErrorMark, { props: { assembled: false } });

    expect(sculpture.create).toHaveBeenCalledOnce();
    expect(sculpture.create).toHaveBeenCalledWith(
      expect.objectContaining({ holdAssembly: true, scatter: SCATTER_SCENE }),
    );
    expect(sculpture.assemble).not.toHaveBeenCalled();
    expect(view.container.querySelector("svg.scattered-mark")?.getAttribute("data-assembled")).toBe(
      "false",
    );

    await view.rerender({ assembled: true });

    expect(sculpture.assemble).toHaveBeenCalledOnce();
    expect(view.container.querySelector("svg.scattered-mark")?.getAttribute("data-assembled")).toBe(
      "true",
    );

    view.unmount();

    expect(sculpture.destroy).toHaveBeenCalledOnce();
  });

  it("swaps the fallback for the canvas once the scene is ready", () => {
    sculpture.create.mockImplementation(({ onReady }: { onReady: () => void }) => {
      onReady();

      return {
        assemble: sculpture.assemble,
        setSuspended: sculpture.setSuspended,
        destroy: sculpture.destroy,
      };
    });

    const view = render(ErrorMark, { props: { assembled: false } });

    expect(
      view.container.querySelector(".error-mark")?.classList.contains("error-mark-ready"),
    ).toBe(true);
  });
});
