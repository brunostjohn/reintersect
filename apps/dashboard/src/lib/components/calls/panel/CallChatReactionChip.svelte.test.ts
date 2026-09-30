import { flushSync, mount, unmount } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import CallChatReactionChipTestHost from "./CallChatReactionChip.test.svelte";

const SHIPIT = {
  id: "emoji-1",
  name: "shipit",
  image: "https://cdn.test/emoji/shipit.png",
  imageTransformedAt: null,
  animated: false,
  deleted: false,
};

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

const setup = (emoji: string, onToggle = vi.fn()) => {
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(CallChatReactionChipTestHost, {
    target,
    props: { emoji, legend: [SHIPIT], onToggle },
  });
  flushSync();
  cleanups.push(async () => {
    await unmount(component);
    target.remove();
  });

  return { target, onToggle };
};

test("renders a custom reaction as its image and names it by shortcode", () => {
  const { target, onToggle } = setup("custom:emoji-1");
  const button = target.querySelector("button");

  expect(target.querySelector("img")?.getAttribute("src")).toBe(SHIPIT.image);
  expect(button?.getAttribute("aria-label")).toContain(":shipit:");
  expect(target.textContent).not.toContain("custom:emoji-1");

  button?.click();

  expect(onToggle).toHaveBeenCalledWith("custom:emoji-1");
});

test("marks a custom reaction without a legend entry as unavailable", () => {
  const { target } = setup("custom:emoji-9");

  expect(target.querySelector("img")).toBeNull();
  expect(target.textContent).toContain(":?:");
  expect(target.querySelector("button")?.getAttribute("aria-label")).toContain(
    "Unavailable custom emoji",
  );
});

test("keeps a Unicode reaction as text", () => {
  const { target } = setup("🎉");

  expect(target.textContent).toContain("🎉");
  expect(target.querySelector("button")?.getAttribute("aria-label")).toContain("🎉");
});
