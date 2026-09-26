// @vitest-environment jsdom

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReferenceEditActions from "./ReferenceEditActions.svelte";

const mounted: Array<ReturnType<typeof mount>> = [];

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("ReferenceEditActions", () => {
  it.each([
    ["Show as block", "block"],
    ["Show as link", "link"],
    ["Copy link", "copy"],
    ["Remove", "remove"],
  ])("%s calls onAction with %s", (label, action) => {
    const onAction = vi.fn();
    mounted.push(mount(ReferenceEditActions, { target: document.body, props: { onAction } }));
    flushSync();

    const button = Array.from(document.querySelectorAll("button")).find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    button?.click();

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith(action);
  });

  it("labels the row for assistive technology", () => {
    mounted.push(
      mount(ReferenceEditActions, { target: document.body, props: { onAction: vi.fn() } }),
    );
    flushSync();

    expect(document.querySelector("fieldset")?.getAttribute("aria-label")).toBe("Link actions");
  });
});
