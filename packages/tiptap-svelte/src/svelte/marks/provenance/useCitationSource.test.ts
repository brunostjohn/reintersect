// @vitest-environment jsdom

import { replyPath } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "./CitationQueryHarness.test.svelte";

const { readQuery, query } = vi.hoisted(() => ({
  readQuery: vi.fn(),
  query: {
    current: undefined as unknown,
    complete: false,
    error: undefined as unknown,
    stale: false,
  },
}));

vi.mock("@reintersect/zero-svelte", () => ({ useZeroQuery: readQuery }));

const mounted: Array<ReturnType<typeof mount>> = [];
const row = {
  id: "post-1",
  teamId: "circle-1",
  team: { slug: "engineering" },
  comments: { id: "reply-1", repliesToId: "parent-1", content: null },
};

const render = () => {
  const component = mount(Harness, { target: document.body });
  mounted.push(component);
  flushSync();
  return component.current();
};

beforeEach(() => {
  query.current = undefined;
  query.complete = false;
  query.error = undefined;
  query.stale = false;
  readQuery.mockReset();
  readQuery.mockReturnValue(query);
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("citation source readiness", () => {
  it("builds a subreply destination from one access-checked source read", () => {
    query.current = row;
    query.complete = true;
    const citation = render();
    expect(readQuery).toHaveBeenCalledTimes(1);
    expect(readQuery.mock.calls[0]?.[0]()).toEqual(
      queries.citations.citedSource({ kind: "reply", ref: "reply-1" }),
    );
    expect(citation.href).toBe(
      replyPath({
        postId: "post-1",
        teamSlug: "engineering",
        replyId: "reply-1",
        parentReplyId: "parent-1",
      }),
    );
    expect(citation).toMatchObject({
      loading: false,
      postId: "post-1",
      teamId: "circle-1",
      replyId: "reply-1",
    });
  });

  it("preserves pending separately from complete-empty", () => {
    expect(render()).toMatchObject({ source: null, loading: true, complete: false });
    query.complete = true;
    expect(render()).toMatchObject({ source: null, loading: false, complete: true });
  });

  it("exposes a source failure without declaring it missing or loading", () => {
    query.error = new Error("Query failed");
    expect(render()).toMatchObject({
      source: null,
      loading: false,
      complete: false,
      error: query.error,
    });
  });

  it("hides the prior source and destination while the target query swaps", () => {
    query.current = row;
    query.complete = true;
    query.stale = true;
    expect(render()).toMatchObject({
      source: null,
      href: undefined,
      postId: undefined,
      loading: true,
      complete: false,
    });
  });
});
