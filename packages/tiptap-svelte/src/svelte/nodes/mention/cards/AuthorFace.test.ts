// @vitest-environment jsdom

import type { ComponentProps } from "svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuthorFace from "./AuthorFace.svelte";

vi.mock("@reintersect/ui", async () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  FacehashAvatar: (await import("./FacehashAvatarStub.test.svelte")).default,
  ReintersectMarkAvatar: (await import("./ReintersectMarkAvatarStub.test.svelte")).default,
}));

const IMAGE_URL = "https://apollo.test/avatars/ada.png";

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

const render = (props: Omit<ComponentProps<typeof AuthorFace>, "id" | "name">) => {
  const target = document.createElement("div");
  document.body.append(target);
  mounted.push(
    mount(AuthorFace, { target, props: { id: "author", name: "Ada Lovelace", ...props } }),
  );
  flushSync();

  return target;
};

const markAvatar = (target: HTMLElement) =>
  target.querySelector('[data-testid="reintersect-mark-avatar"]');

describe("AuthorFace", () => {
  it("renders the mark avatar and no image for the agent", () => {
    const target = render({ imageUrl: IMAGE_URL, isAgent: true, class: "size-5" });

    expect(markAvatar(target)?.getAttribute("class")).toBe("size-5");
    expect(target.querySelector("img")).toBeNull();
  });

  it("keeps the agent face over the app face", () => {
    const target = render({ imageUrl: IMAGE_URL, isAgent: true, isApp: true });

    expect(markAvatar(target)).not.toBeNull();
    expect(target.querySelector("img")).toBeNull();
  });

  it("renders the person avatar for a member", () => {
    const target = render({ imageUrl: IMAGE_URL });

    expect(markAvatar(target)).toBeNull();
    expect(target.querySelector("img")?.getAttribute("src")).toBe(IMAGE_URL);
  });

  it("renders the app image for an app", () => {
    const target = render({ imageUrl: IMAGE_URL, isApp: true });

    expect(markAvatar(target)).toBeNull();
    expect(target.querySelector("img")?.getAttribute("src")).toBe(IMAGE_URL);
    expect(target.querySelector("img")?.getAttribute("alt")).toBe("");
  });
});
