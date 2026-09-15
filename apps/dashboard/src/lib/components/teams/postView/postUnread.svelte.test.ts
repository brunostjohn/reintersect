import { deterministicUlid } from "@reintersect/database/ulid";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { providePostUnread } from "./postUnread.svelte";

const mocks = vi.hoisted(() => ({
  queries: [] as { query: () => string | undefined; options: unknown }[],
  refs: [] as {
    id: string;
    sortPath: string;
    replyId: string;
    parent: { replyId: string } | null;
  }[],
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    events: {
      replyReferences: () => "refs",
      postReadWatermark: () => "post",
      threadReadWatermarks: () => "threads",
    },
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => string | undefined, options?: unknown) => {
    mocks.queries.push({ query, options });
    return {
      get complete() {
        return query() !== undefined;
      },
      get current() {
        const name = query();
        if (name === "refs") return mocks.refs;
        if (name === "post") return { lastSeenReplyTime: 10 };
        if (name === "threads") return [{ commentId: "own-root", lastSeenSubreplyTime: 20 }];
        return undefined;
      },
    };
  },
}));
vi.mock("svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("svelte")>()),
  setContext: <T>(_key: unknown, value: T) => value,
}));

describe("post unread subscriptions", () => {
  it("releases watermark queries after capture while retaining reference-derived unread state", () => {
    mocks.queries = [];
    mocks.refs = [
      {
        id: deterministicUlid(30, "reply"),
        sortPath: "a",
        replyId: "reply",
        parent: { replyId: "own-root" },
      },
    ];
    const holder: { state?: ReturnType<typeof providePostUnread> } = {};
    const cleanup = $effect.root(() => {
      holder.state = providePostUnread(() => ({
        postId: "post",
        teamId: "team",
        viewport: { first: { sortPath: "" }, last: { sortPath: "" } },
      }));
    });
    flushSync();
    expect(holder.state?.ready).toBe(true);
    expect(holder.state?.totalUnread).toBe(1);
    expect(holder.state?.isUnread("reply")).toBe(true);
    expect(holder.state?.nextUnread?.createdAt).toBe(30);
    expect(mocks.queries.map(({ query }) => query())).toEqual(["refs", undefined, undefined]);
    expect(mocks.queries.slice(1).map(({ options }) => options)).toEqual([
      { ttl: "none" },
      { ttl: "none" },
    ]);
    cleanup();
  });
});
