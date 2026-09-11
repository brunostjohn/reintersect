import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createState } from "$lib/components/homepage/chapter-state";
import ProductCanvas from "./ProductCanvas.svelte";

vi.mock("@reintersect/ui", async () => {
  const { default: Avatar } = await import("./test-avatar.svelte");

  return { BlobatarAvatar: Avatar };
});

vi.mock("@reintersect/ui/utils", () => ({
  cn: (...classes: Array<string | false | undefined>) =>
    classes.filter((className): className is string => Boolean(className)).join(" "),
}));

class TestResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderCanvas = ({ compose, source }: { compose: number; source: number }) => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);

  return render(ProductCanvas, {
    props: {
      state: createState(1, {
        layers: { compose, source, conversation: 0, agent: 0, github: 0 },
      }),
      onAction: vi.fn(),
      active: false,
    },
  });
};

describe("source pane navigation", () => {
  it("keeps the back control mounted and transparent while the draft is open", () => {
    const view = renderCanvas({ compose: 1, source: 0 });
    const navigation = view.container.querySelector(".product-source-navigation");

    expect(navigation).not.toBeNull();
    expect(navigation?.getAttribute("style")).toContain("opacity: 0");
  });

  it("shows the back control at full strength once the source layer owns the pane", () => {
    const view = renderCanvas({ compose: 0, source: 1 });
    const navigation = view.container.querySelector(".product-source-navigation");

    expect(navigation?.getAttribute("style")).toContain("opacity: 1");
  });
});
