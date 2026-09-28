import { cleanup, render } from "@testing-library/svelte";
import { afterEach, expect, test } from "vitest";
import RowAvatar from "./RowAvatar.svelte";

afterEach(cleanup);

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
