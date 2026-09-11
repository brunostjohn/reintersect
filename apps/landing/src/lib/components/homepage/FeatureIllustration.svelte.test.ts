import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FeatureIllustration from "./FeatureIllustration.svelte";
import { FEATURES } from "./features";

vi.mock("@reintersect/ui", async () => {
  const { default: Avatar } = await import("$lib/components/homepage/product/test-avatar.svelte");

  return { BlobatarAvatar: Avatar };
});

vi.mock("@reintersect/ui/utils", () => ({
  cn: (...classes: Array<string | false | undefined>) =>
    classes.filter((className): className is string => Boolean(className)).join(" "),
}));

class TestResizeObserver {
  observe() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("feature illustrations", () => {
  for (const feature of FEATURES) {
    for (const expanded of [false, true]) {
      it(`renders ${feature.id} ${expanded ? "expanded" : "compact"}`, () => {
        const view = render(FeatureIllustration, { props: { featureId: feature.id, expanded } });
        const art = view.container.querySelector("[data-feature-illustration]");

        expect(art?.textContent?.trim()).not.toBe("");
      });
    }
  }
});
