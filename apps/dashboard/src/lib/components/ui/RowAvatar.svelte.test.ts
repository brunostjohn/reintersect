import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import RowAvatar from "./RowAvatar.svelte";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("transitions from loading to facehash when a photo-less profile arrives", async () => {
  const view = render(RowAvatar, {
    props: { memberId: "member-ada", sizes: "32px", user: null },
  });

  expect(view.container.querySelector(".shimmer-block")).not.toBeNull();
  expect(view.container.querySelector("[data-facehash-face]")).toBeNull();

  await view.rerender({ user: { name: "Ada Lovelace", image: null } });

  expect(view.container.querySelector(".shimmer-block")).toBeNull();
  expect(view.container.querySelector("[data-facehash-face]")).not.toBeNull();
});

test("falls back to the facehash when the profile never arrives", async () => {
  vi.useFakeTimers();

  const view = render(RowAvatar, {
    props: { memberId: "member-ada", sizes: "32px", user: null },
  });

  expect(view.container.querySelector(".shimmer-block")).not.toBeNull();

  await vi.advanceTimersByTimeAsync(3000);
  await tick();

  expect(view.container.querySelector(".shimmer-block")).toBeNull();
  expect(view.container.querySelector("[data-facehash-face]")).not.toBeNull();
});
