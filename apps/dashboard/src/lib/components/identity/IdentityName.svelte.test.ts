import { m } from "@reintersect/copy/messages";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, expect, it, vi } from "vitest";
import { actorIdentity } from "$lib/identity/actorIdentity";
import IdentityName from "./IdentityName.svelte";

vi.mock("$lib/utils", () => ({ wrapApollo: () => undefined }));

afterEach(cleanup);

it("keeps a skeleton through partial author hydration and replaces it with the loaded name", async () => {
  const options = { fallbackId: "member-1" };
  const { container, rerender } = render(IdentityName, {
    name: actorIdentity(undefined, options).name,
  });

  expect(container.querySelector(".shimmer-block")?.tagName).toBe("SPAN");
  expect(container.textContent?.trim()).toBe("");

  await rerender({
    name: actorIdentity(
      {
        id: "member-1",
        kind: "member",
        member: { id: "member-1", user: { name: "", firstName: "", lastName: "" } },
      },
      options,
    ).name,
  });

  expect(container.querySelector(".shimmer-block")).toBeNull();
  expect(container.textContent?.trim()).toBe(m.common_labels_member());

  await rerender({
    name: actorIdentity({ id: "member-1", kind: "member", member: { id: "member-1" } }, options)
      .name,
  });

  expect(container.querySelector(".shimmer-block")).not.toBeNull();
  expect(container.textContent?.trim()).toBe("");

  await rerender({
    name: actorIdentity(
      {
        id: "member-1",
        kind: "member",
        member: { id: "member-1", user: { name: "Ada Lovelace" } },
      },
      options,
    ).name,
  });

  expect(container.querySelector(".shimmer-block")).toBeNull();
  expect(container.textContent?.trim()).toBe("Ada Lovelace");
});
