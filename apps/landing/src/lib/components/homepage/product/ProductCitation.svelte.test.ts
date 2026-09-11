import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createState } from "$lib/components/homepage/chapter-state";
import ProductCitation from "./ProductCitation.svelte";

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

const renderCitation = () => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);

  return render(ProductCitation, {
    props: {
      state: createState(0, { citation: "engineering", citationProgress: 1 }),
      onAction: vi.fn(),
      compact: false,
      source: "engineering",
      children: createRawSnippet(() => ({
        render: () => "<span>Everything after the board is under 15%.</span>",
      })),
    },
  });
};

describe("citation source avatar", () => {
  it("keeps the portrait and the connector as separate children", () => {
    const view = renderCitation();
    const avatar = view.container.querySelector(".demo-citation-avatar");

    expect(avatar).not.toBeNull();
    expect(avatar?.querySelectorAll(":scope > span")).toHaveLength(2);
    expect(avatar?.querySelectorAll(".demo-citation-connector")).toHaveLength(1);
    expect(avatar?.firstElementChild?.classList.contains("demo-citation-connector")).toBe(false);
  });

  it("scopes the connector rule to the connector class", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/lib/components/homepage/product/citation.css"),
      "utf8",
    );

    expect(css).toContain(".demo-citation-connector");
    expect(css).not.toContain(".demo-citation-avatar > span");
  });
});
