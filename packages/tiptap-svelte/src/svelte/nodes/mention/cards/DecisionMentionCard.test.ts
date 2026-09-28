// @vitest-environment jsdom

import type { ComponentProps } from "svelte";
import { m } from "@reintersect/copy/messages";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DecisionMentionCard from "./DecisionMentionCard.svelte";

vi.mock("@reintersect/ui", async () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  useTimestamp: () => ({ time: "3m" }),
  FacehashAvatar: (await import("./DecisionContributorAvatarStub.test.svelte")).default,
}));

const PARENT_TITLE = "Planning discussion";

const CIRCLE_NAME = "Product";

const THREAD_RING = "ring-[color:var(--thread-surface,hsl(var(--background)))]";

const mounted: Array<{ component: ReturnType<typeof mount>; target: HTMLElement }> = [];

const render = (props: Partial<ComponentProps<typeof DecisionMentionCard>> = {}) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push({
    component: mount(DecisionMentionCard, {
      target,
      props: {
        status: "current",
        circleName: CIRCLE_NAME,
        circleEmoji: "✨",
        circleHref: "#product",
        parentTitle: PARENT_TITLE,
        title: "Keep the weekly planning ritual",
        createdAt: 0,
        replyCount: 4,
        contributors: [{ id: "ada", name: "Ada Lovelace" }],
        onopen: () => undefined,
        ...props,
      },
    }),
    target,
  });
  flushSync();
  return target;
};

const avatarClass = (target: HTMLElement) =>
  target.querySelector('[data-testid="contributor-avatar"]')?.getAttribute("class") ?? "";

afterEach(async () => {
  await Promise.all(mounted.map(({ component }) => unmount(component)));
  for (const { target } of mounted.splice(0)) target.remove();
});

describe("DecisionMentionCard", () => {
  it("renders the circle, parent title and panel ring by default", () => {
    const target = render();

    expect(target.querySelector('a[href="#product"]')?.textContent).toContain(CIRCLE_NAME);
    expect(target.textContent).toContain(PARENT_TITLE);
    expect(target.textContent).not.toContain(m.common_labels_decision());
    expect(avatarClass(target)).toContain("ring-primary-foreground");
  });

  it("renders the decision label without circle or parent title inline", () => {
    const target = render({ variant: "inline" });

    expect(target.textContent).toContain(m.common_labels_decision());
    expect(target.querySelector('a[href="#product"]')).toBeNull();
    expect(target.textContent).not.toContain(CIRCLE_NAME);
    expect(target.textContent).not.toContain(PARENT_TITLE);
  });

  it("rings inline avatars with the thread surface", () => {
    const target = render({ variant: "inline" });

    expect(avatarClass(target)).toContain(THREAD_RING);
    expect(avatarClass(target)).not.toContain("ring-primary-foreground");
  });

  it("shows a skeleton for contributors whose identity is loading", () => {
    const target = render({
      contributors: [
        { id: "loading", name: undefined, loading: true },
        { id: "ada", name: "Ada Lovelace" },
      ],
    });

    expect(target.querySelector('[data-id="loading"]')?.getAttribute("data-loading")).toBe("true");
    expect(target.querySelector('[data-id="ada"]')?.getAttribute("data-loading")).toBe("false");
  });

  it("renders inline without a parent title", () => {
    const target = render({ variant: "inline", parentTitle: undefined });

    expect(target.textContent).toContain("Keep the weekly planning ritual");
  });
});
