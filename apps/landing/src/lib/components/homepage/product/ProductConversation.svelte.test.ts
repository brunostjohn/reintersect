import type { DemoState } from "./types";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createState } from "$lib/components/homepage/chapter-state";
import ProductConversation from "./ProductConversation.svelte";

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

const renderConversation = (overrides: Partial<DemoState> = {}) => {
  vi.stubGlobal("ResizeObserver", TestResizeObserver);

  return render(ProductConversation, {
    props: {
      state: createState(0, {
        decision: true,
        decisionInsertionProgress: 1,
        decisionProgress: 1,
        decisionPhase: "published",
        replyCount: 5,
        replyReveals: [1, 1, 1, 1],
        subreplyProgress: 1,
        clarificationProgress: 1,
        ...overrides,
      }),
      onAction: vi.fn(),
      compact: false,
    },
  });
};

const clarificationArticle = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-demo="reply-clarification"]');

describe("clarification reply highlight", () => {
  it("marks the arriving reply as new until it has been read", () => {
    const view = renderConversation({ clarificationSeenProgress: 0 });
    const badge = clarificationArticle(view.container)?.querySelector<HTMLElement>(
      ".demo-reply-new",
    );

    expect(badge?.textContent).toBe("New");
    expect(badge?.style.display).toBe("");
    expect(badge?.style.opacity).toBe("1");
  });

  it("removes the badge once the reply counts as seen", () => {
    const view = renderConversation({ clarificationSeenProgress: 1 });
    const badge = clarificationArticle(view.container)?.querySelector<HTMLElement>(
      ".demo-reply-new",
    );

    expect(badge?.style.display).toBe("none");
    expect(badge?.style.opacity).toBe("0");
  });

  it("paints the app's permalink ring on the reply the update is based on", () => {
    const view = renderConversation({ clarificationRingAlpha: 1 });

    expect(clarificationArticle(view.container)?.style.boxShadow).toContain("inset 0 0 0 2px");
  });

  it("leaves the ring transparent before the reply lands", () => {
    const view = renderConversation({ clarificationRingAlpha: 0 });

    expect(clarificationArticle(view.container)?.style.boxShadow).toContain("0%");
  });
});
