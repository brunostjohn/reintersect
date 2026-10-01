import type { ConversationEvent } from "./types";
import { deterministicUlid } from "@reintersect/database/ulid";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThreadComposerState } from "./threadComposerState.svelte";
import { threadFollow } from "./threadFollow.svelte";

interface TailQueryState {
  complete: boolean;
  stale: boolean;
  error: Error | undefined;
  current: { id: string; sortPath: string; replyId: string } | undefined;
}

const mocks = vi.hoisted(() => ({
  queries: [] as (() => unknown)[],
  state: undefined as TailQueryState | undefined,
  capture: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@reintersect/zero", () => ({
  queries: { events: { threadReplyTail: (args: unknown) => args } },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("svelte-sonner", () => ({ toast: { error: mocks.error } }));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => {
    mocks.queries.push(query);
    return {
      get complete() {
        return mocks.state?.complete;
      },
      get current() {
        return mocks.state?.current;
      },
      get stale() {
        return mocks.state?.stale;
      },
      get error() {
        return mocks.state?.error;
      },
    };
  },
}));

const cleanups: (() => void)[] = [];
const rootEventId = deterministicUlid(1, "root");
const row = (replyId: string, parent: string | null = "root") => {
  const id = deterministicUlid(parent ? 2 : 1, replyId);
  return {
    id,
    replyId,
    sortPath: parent ? `${rootEventId}${id}` : id,
    reply: { id: replyId, repliesToId: parent },
  } as ConversationEvent;
};
const mount = (rows: ConversationEvent[], provenEnd = false) => {
  mocks.queries = [];
  const query = $state<TailQueryState>({
    complete: false,
    stale: false,
    error: undefined,
    current: undefined,
  });
  mocks.state = query;
  const composer = new ThreadComposerState();
  const list = $state({
    loadedRows: rows,
    provenEnd,
    navigationInteraction: 0,
    followingKey: null as string | null,
  });
  const controller = {
    get loadedRows() {
      return list.loadedRows;
    },
    get provenEnd() {
      return list.provenEnd;
    },
    get navigationInteraction() {
      return list.navigationInteraction;
    },
    get followingKey() {
      return list.followingKey;
    },
    followKey: vi.fn((key: string) => {
      list.followingKey = key;
    }),
    stopFollowing: vi.fn(() => {
      list.followingKey = null;
    }),
    refresh: vi.fn(),
    ensureVisible: vi.fn(),
  };
  const holder: { value?: ReturnType<typeof threadFollow> } = {};
  const context = $state({ post: { id: "post", teamId: "team" } });
  const cleanup = $effect.root(() => {
    holder.value = threadFollow(() => ({
      postId: context.post.id,
      teamId: context.post.teamId,
      composer,
      controller,
    }));
  });
  cleanups.push(cleanup);
  flushSync();
  if (!holder.value) throw new Error("Missing thread follow");
  return { follow: holder.value, composer, list, controller, query, cleanup, context };
};

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("thread following", () => {
  it("uses a loaded thread boundary immediately while subscribing to its tail", () => {
    const { composer, controller } = mount([row("root", null), row("last"), row("next", null)]);
    composer.open("root");
    flushSync();
    expect(controller.followKey).toHaveBeenCalledWith("last", {
      id: row("last").id,
      sortPath: row("last").sortPath,
    });
    expect(mocks.queries[0]?.()).toEqual({ postId: "post", teamId: "team", rootReplyId: "root" });
    expect(mocks.capture).toHaveBeenCalledWith("post_thread_follow_requested", {
      post_id: "post",
      source: "reply",
    });
  });

  it("keeps following remote and own replies beyond a loaded thread boundary", () => {
    const { composer, controller, query, follow } = mount([
      row("root", null),
      row("last"),
      row("next", null),
    ]);
    composer.open("root");
    flushSync();
    expect(mocks.queries[0]?.()).toEqual({ postId: "post", teamId: "team", rootReplyId: "root" });
    query.complete = true;
    query.current = { id: "remote-event", sortPath: `${rootEventId}Z1`, replyId: "remote" };
    flushSync();
    expect(controller.followKey).toHaveBeenLastCalledWith("remote", expect.anything());
    follow.created("own", "root");
    query.current = { id: "own-event", sortPath: `${rootEventId}Z2`, replyId: "own" };
    flushSync();
    expect(controller.followKey).toHaveBeenLastCalledWith("own", expect.anything());
    expect(controller.refresh).toHaveBeenCalledWith("own", { allowInsert: true });
  });

  it("recognizes an event after the thread even when its root is no longer loaded", () => {
    const next = {
      ...row("next", null),
      replyId: null,
      reply: undefined,
      kind: "postResolved",
    } as ConversationEvent;
    const { composer, controller } = mount([row("last"), next]);
    composer.open("root");
    flushSync();
    expect(controller.followKey).toHaveBeenCalledWith("last", expect.anything());
    expect(mocks.queries[0]?.()).toEqual({ postId: "post", teamId: "team", rootReplyId: "root" });
  });

  it("uses a proven collection end for a root without subreplies", () => {
    const { composer, controller } = mount([row("root", null)], true);
    composer.open("root");
    flushSync();
    expect(controller.followKey).toHaveBeenCalledWith("root", expect.anything());
    expect(mocks.queries[0]?.()).toEqual({ postId: "post", teamId: "team", rootReplyId: "root" });
  });

  it("does not mistake an unproven loaded edge for the latest reply", () => {
    const { composer, controller, query } = mount([row("root", null), row("middle")]);
    composer.open("root");
    flushSync();
    expect(mocks.queries[0]?.()).toEqual({ postId: "post", teamId: "team", rootReplyId: "root" });
    query.current = { id: "tail-event", sortPath: "tail-path", replyId: "actual-tail" };
    flushSync();
    expect(controller.followKey).not.toHaveBeenCalled();
    query.complete = true;
    flushSync();
    expect(controller.followKey).toHaveBeenCalledWith("actual-tail", {
      id: "tail-event",
      sortPath: "tail-path",
    });
  });

  it("abandons a delayed tail lookup after the reader starts scrolling", () => {
    const { composer, controller, query, list } = mount([row("middle")]);
    composer.open("root");
    flushSync();
    list.navigationInteraction += 1;
    query.complete = true;
    query.current = { id: "tail-event", sortPath: "tail-path", replyId: "actual-tail" };
    flushSync();
    expect(controller.followKey).not.toHaveBeenCalled();
    expect(mocks.queries[0]?.()).toBeUndefined();
  });

  it("follows new replies until user navigation, then resumes only from the target pill", () => {
    const { composer, controller, list, follow } = mount([
      row("root", null),
      row("last"),
      row("next", null),
    ]);
    composer.open("root");
    flushSync();
    list.loadedRows = [row("root", null), row("last"), row("new"), row("next", null)];
    flushSync();
    expect(controller.followKey).toHaveBeenLastCalledWith("new", expect.anything());
    list.navigationInteraction += 1;
    list.followingKey = null;
    flushSync();
    controller.followKey.mockClear();
    list.loadedRows = [
      row("root", null),
      row("last"),
      row("new"),
      row("newest"),
      row("next", null),
    ];
    follow.created("own", "root");
    flushSync();
    expect(controller.followKey).not.toHaveBeenCalled();
    expect(controller.refresh).toHaveBeenCalledWith("own", { allowInsert: true });
    expect(controller.ensureVisible).toHaveBeenCalledWith("own");
    expect(composer.floatingTargetId).toBe("root");
    follow.resume();
    flushSync();
    expect(controller.followKey).toHaveBeenCalledWith("newest", expect.anything());
  });

  it("restores draft targets without moving the reading position", () => {
    const { composer, controller } = mount([row("root", null), row("last"), row("next", null)]);
    composer.restoreTarget("root");
    flushSync();
    expect(controller.followKey).not.toHaveBeenCalled();
    expect(mocks.queries[0]?.()).toBeUndefined();
  });

  it("reveals a sent reply to a restored thread outside the loaded run", () => {
    const { composer, controller, follow } = mount([row("other", null)]);
    composer.restoreTarget("root");
    flushSync();

    follow.created("own", "root");

    expect(controller.refresh).toHaveBeenCalledWith("own", { allowInsert: true });
    expect(controller.ensureVisible).toHaveBeenCalledWith("own");
    expect(controller.followKey).not.toHaveBeenCalled();
  });

  it("continues active following to the sent reply", () => {
    const { composer, controller, follow, list } = mount([row("root", null)], true);
    composer.open("root");
    flushSync();

    follow.created("own", "root");
    list.loadedRows = [row("root", null), row("own")];
    flushSync();

    expect(controller.followKey).toHaveBeenLastCalledWith("own", expect.anything());
    expect(controller.ensureVisible).not.toHaveBeenCalled();
  });

  it("does not navigate a late send after the reader selects another target", () => {
    const { composer, controller, follow } = mount([row("root", null)], true);
    composer.restoreTarget("other");
    flushSync();

    follow.created("own", "root");

    expect(controller.refresh).toHaveBeenCalledWith("own", { allowInsert: true });
    expect(controller.ensureVisible).not.toHaveBeenCalled();
    expect(controller.followKey).not.toHaveBeenCalled();
  });

  it("refreshes a late thread reply after its target is cleared without navigation", () => {
    const { composer, controller, follow } = mount([row("root", null)], true);
    composer.open("root");
    flushSync();
    composer.clearFloatingTarget();
    flushSync();
    controller.followKey.mockClear();

    follow.created("own", "root");

    expect(controller.refresh).toHaveBeenCalledWith("own", { allowInsert: true });
    expect(controller.ensureVisible).not.toHaveBeenCalled();
    expect(controller.followKey).not.toHaveBeenCalled();
  });

  it("does not resume a paused thread when Zero refreshes the post record", () => {
    const { composer, controller, list, context } = mount([row("root", null)], true);
    composer.open("root");
    flushSync();
    list.navigationInteraction += 1;
    list.followingKey = null;
    flushSync();
    controller.followKey.mockClear();
    context.post = { id: "post", teamId: "team" };
    flushSync();
    expect(controller.followKey).not.toHaveBeenCalled();
  });

  it("releases following when the target clears and preserves post-send visibility", () => {
    const { composer, controller, follow } = mount([row("root", null)], true);
    composer.open("root");
    flushSync();
    composer.clearFloatingTarget();
    flushSync();
    expect(controller.followingKey).toBeNull();
    follow.created("post-reply");
    expect(controller.refresh).toHaveBeenCalledWith("post-reply", { allowInsert: true });
    expect(controller.ensureVisible).toHaveBeenCalledWith("post-reply");
  });

  it("keeps the selected target and ends following if the fallback query fails", () => {
    const { composer, controller, query } = mount([row("middle")]);
    composer.open("root");
    flushSync();
    query.error = new Error("query failed");
    flushSync();
    expect(controller.followingKey).toBeNull();
    expect(composer.floatingTargetId).toBe("root");
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.queries[0]?.()).toBeUndefined();
  });

  it.each(["timeout", "empty", "error"])(
    "silently abandons an unresolved lookup on %s",
    (failure) => {
      vi.useFakeTimers();
      const { composer, controller, query } = mount([row("middle")]);
      composer.open("root");
      flushSync();
      if (failure === "empty") query.complete = true;
      if (failure === "error") query.error = new Error("query failed");
      flushSync();
      vi.advanceTimersByTime(10_000);
      flushSync();
      expect(mocks.error).not.toHaveBeenCalled();
      expect(controller.followingKey).toBeNull();
      expect(composer.floatingTargetId).toBe("root");
      expect(mocks.queries[0]?.()).toBeUndefined();
    },
  );

  it.each(["timeout", "empty", "error"])(
    "preserves locally established following on lookup %s",
    (failure) => {
      vi.useFakeTimers();
      const { composer, controller, query } = mount([
        row("root", null),
        row("last"),
        row("next", null),
      ]);
      composer.open("root");
      flushSync();
      expect(controller.followingKey).toBe("last");
      if (failure === "empty") query.complete = true;
      if (failure === "error") query.error = new Error("query failed");
      flushSync();
      vi.advanceTimersByTime(10_000);
      flushSync();
      expect(mocks.error).not.toHaveBeenCalled();
      expect(controller.followingKey).toBe("last");
      query.error = undefined;
      query.complete = true;
      query.current = { id: "remote-event", sortPath: `${rootEventId}Z1`, replyId: "remote" };
      flushSync();
      expect(controller.followingKey).toBe("remote");
    },
  );
});
