import { expect, test, vi } from "vitest";
import { readActivityLocation } from "./activityLocation.svelte";

vi.mock("$app/navigation", () => ({ afterNavigate: vi.fn(), goto: vi.fn() }));
vi.mock("$app/state", () => ({ navigating: { type: null }, page: {} }));

const read = (query: string) => readActivityLocation(new URL(`https://app.test/activity?${query}`));

test("reads the filter, row, subject, origin and focus of an Activity link", () => {
  const focus = new URLSearchParams({ focus: "s:conversation:post-1:comment-1:01JEVENT" });

  expect(read(`filter=unread&item=item-1&subject=conversation:post-1&from=push&${focus}`)).toEqual({
    filter: "unread",
    item: "item-1",
    subject: "conversation:post-1",
    from: "push",
    focus: {
      _tag: "stream",
      position: { streamKind: "conversation", streamId: "post-1", key: "01JEVENT" },
      target: "comment-1",
    },
  });
});

test("reads an occurrence focus and drops one that isn't a focus", () => {
  expect(read("focus=o%3A%3Astatus%3Achange-1").focus).toEqual({
    _tag: "occurrence",
    occurrenceKey: "status:change-1",
  });
  expect(read("focus=s%3Aelsewhere%3Ax%3Ay").focus).toBeNull();
  expect(read("item=item-1")).toEqual({
    filter: "all",
    item: "item-1",
    subject: null,
    from: null,
    focus: null,
  });
});
