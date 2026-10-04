// @vitest-environment jsdom

import type { ReactiveQuery, ReactiveQueryStatus } from "#svelte/adapters/reactiveQuery.ts";
import type { CitationSourceArgs, CitationSourceData } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Harness from "./CitationQueryHarness.test.svelte";

const REPLY_HREF = "/circles/engineering/conversation/post-1/reply/parent-1/reply-1";

const query = {
  current: undefined as CitationSourceData | undefined,
  status: "loading" as ReactiveQueryStatus,
  stale: false,
  error: undefined as unknown,
  details: { source: "static" } as const,
};
const readSource = vi.fn<(args: () => CitationSourceArgs) => ReactiveQuery<CitationSourceData>>();

const mounted: Array<ReturnType<typeof mount>> = [];
const source: CitationSourceData = {
  message: {
    authorId: "member-1",
    author: { id: "member-1", kind: "member", name: "Ada", imageUrl: undefined },
    content: null,
    createdAt: 1,
    editedAt: null,
  },
  href: REPLY_HREF,
  postId: "post-1",
  teamId: "circle-1",
};

const render = () => {
  const component = mount(Harness, {
    target: document.body,
    props: { data: { useCitationSource: readSource } },
  });
  mounted.push(component);
  flushSync();
  return component.current();
};

beforeEach(() => {
  query.current = undefined;
  query.status = "loading";
  query.error = undefined;
  readSource.mockReset();
  readSource.mockReturnValue(query);
});

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("citation source readiness", () => {
  it("passes the adapter's destination and navigation identity through one read", () => {
    query.current = source;
    query.status = "complete";
    const citation = render();
    expect(readSource).toHaveBeenCalledTimes(1);
    expect(readSource.mock.calls[0]?.[0]()).toEqual({ kind: "reply", ref: "reply-1" });
    expect(citation).toMatchObject({
      href: REPLY_HREF,
      loading: false,
      postId: "post-1",
      teamId: "circle-1",
      replyId: "reply-1",
      source: source.message,
    });
  });

  it("preserves pending separately from complete-empty", () => {
    expect(render()).toMatchObject({ source: null, loading: true, complete: false });
    query.status = "notFound";
    expect(render()).toMatchObject({ source: null, loading: false, complete: true });
  });

  it("exposes a source failure without declaring it missing or loading", () => {
    query.status = "error";
    query.error = new Error("Query failed");
    expect(render()).toMatchObject({
      source: null,
      loading: false,
      complete: false,
      error: query.error,
    });
  });
});
