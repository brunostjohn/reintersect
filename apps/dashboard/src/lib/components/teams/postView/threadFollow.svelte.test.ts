import type { ListViewport, ReaderScrollPosition } from "@reintersect/zero-virtual-list";
import type { ConversationEvent } from "./types";
import { deterministicUlid } from "@reintersect/database/ulid";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThreadComposerState } from "./threadComposerState.svelte";
import { SENT_REPLY_NOTICE_MS, THREAD_RETURN_QUIET_MS, threadFollow } from "./threadFollow.svelte";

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
    viewport: { top: 0, bottom: 600, offset: 0, maxOffset: 5000 } as ListViewport,
    readerScroll: null as ReaderScrollPosition | null,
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
    get viewport() {
      return list.viewport;
    },
    get readerScroll() {
      return list.readerScroll;
    },
    spanOf: (key: string | number) => {
      const index = list.loadedRows.findIndex((event) => (event.replyId ?? event.id) === key);
      if (index === -1) return undefined;
      return {
        startIndex: index,
        endIndex: index,
        start: index * 100,
        end: (index + 1) * 100,
        size: 100,
      };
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
    expect(controller.followKey).toHaveBeenLastCalledWith("own");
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

  it("does not follow a delayed tail result after the reader starts scrolling", () => {
    const { composer, controller, query, list } = mount([row("middle")]);
    composer.open("root");
    flushSync();
    list.navigationInteraction += 1;
    query.complete = true;
    query.current = { id: "tail-event", sortPath: "tail-path", replyId: "actual-tail" };
    flushSync();
    expect(controller.followKey).not.toHaveBeenCalled();
    expect(mocks.queries[0]?.()).toEqual({ postId: "post", teamId: "team", rootReplyId: "root" });
  });

  it("preserves a distant reader until the target pill resumes following", () => {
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
    list.viewport = { top: 3000, bottom: 3600, offset: 3000, maxOffset: 5000 };
    follow.created("own", "root");
    flushSync();
    expect(controller.followKey).not.toHaveBeenCalled();
    expect(controller.refresh).toHaveBeenCalledWith("own", { allowInsert: true });
    expect(follow.sentReplyId).toBe("own");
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

  it("offers a sent reply outside the loaded run without moving the reader", () => {
    const { composer, controller, follow } = mount([row("other", null)]);
    composer.restoreTarget("root");
    flushSync();

    follow.created("own", "root");

    expect(controller.refresh).toHaveBeenCalledWith("own", { allowInsert: true });
    expect(controller.ensureVisible).not.toHaveBeenCalled();
    expect(controller.followKey).not.toHaveBeenCalled();
    expect(follow.sentReplyId).toBe("own");
  });

  it("continues active following to the sent reply", () => {
    const { composer, controller, follow, list } = mount([row("root", null)], true);
    composer.open("root");
    flushSync();

    follow.created("own", "root");
    expect(controller.followKey).toHaveBeenLastCalledWith("own");
    flushSync();
    expect(controller.followingKey).toBe("own");
    list.loadedRows = [row("root", null), row("own")];
    flushSync();

    expect(controller.followKey).toHaveBeenLastCalledWith("own");
    expect(controller.ensureVisible).not.toHaveBeenCalled();
  });

  it("a nearby send resumes following before the optimistic row reaches the list", () => {
    const { composer, controller, follow, list } = mount([row("root", null), row("last")], true);
    composer.open("root");
    flushSync();
    list.navigationInteraction += 1;
    list.followingKey = null;
    flushSync();

    follow.created("own", "root");
    flushSync();
    expect(controller.followingKey).toBe("own");
    expect(follow.sentReplyId).toBeUndefined();
  });

  it("does not treat the edge of an incomplete loaded page as a nearby thread end", () => {
    const { composer, controller, follow } = mount([row("root", null), row("middle")]);
    composer.restoreTarget("root");
    flushSync();
    follow.created("own", "root");
    expect(controller.followKey).not.toHaveBeenCalled();
    expect(follow.sentReplyId).toBe("own");
  });

  it("a distant send offers navigation and clicking it follows the sent reply", () => {
    const { composer, controller, follow, list } = mount([row("root", null), row("last")], true);
    composer.restoreTarget("root");
    list.viewport = { top: 3000, bottom: 3600, offset: 3000, maxOffset: 5000 };
    flushSync();

    follow.created("own", "root");
    expect(controller.followKey).not.toHaveBeenCalled();
    expect(follow.sentReplyId).toBe("own");
    expect(mocks.capture).toHaveBeenCalledWith("post_sent_reply_reveal_offered", {
      post_id: "post",
      reply_id: "own",
    });
    follow.viewSentReply();
    flushSync();
    expect(controller.followingKey).toBe("own");
    expect(follow.sentReplyId).toBeUndefined();
    expect(mocks.capture).toHaveBeenCalledWith("post_sent_reply_reveal_requested", {
      post_id: "post",
      reply_id: "own",
    });
  });

  it("a new distant send replaces the notice and restarts its expiry", () => {
    vi.useFakeTimers();
    const { follow } = mount([row("other", null)]);
    follow.created("first");
    flushSync();
    vi.advanceTimersByTime(SENT_REPLY_NOTICE_MS - 100);
    follow.created("second");
    flushSync();
    vi.advanceTimersByTime(100);
    expect(follow.sentReplyId).toBe("second");
    vi.advanceTimersByTime(SENT_REPLY_NOTICE_MS);
    expect(follow.sentReplyId).toBeUndefined();
  });

  it.each(["visible", "target", "post"])("clears the sent reply notice on %s", (reason) => {
    const { follow, composer, list, context } = mount([row("other", null)]);
    follow.created("own");
    flushSync();
    expect(follow.sentReplyId).toBe("own");
    if (reason === "visible") list.loadedRows = [row("own", null)];
    if (reason === "target") composer.restoreTarget("another");
    if (reason === "post") context.post = { id: "another", teamId: "team" };
    flushSync();
    expect(follow.sentReplyId).toBeUndefined();
  });

  it.each(["new reply", "scroll away", "explicit resume"])(
    "silently arms inside the larger return area until %s",
    (action) => {
      vi.useFakeTimers();
      const { composer, controller, list, follow } = mount([
        row("root", null),
        ...Array.from({ length: 12 }, (_, index) => row(`reply-${index}`)),
        row("next", null),
      ]);
      composer.open("root");
      flushSync();
      list.navigationInteraction += 1;
      list.followingKey = null;
      flushSync();
      controller.followKey.mockClear();
      list.viewport = { top: 610, bottom: 1210, offset: 610, maxOffset: 5000 };
      list.readerScroll = { from: 400, to: 610 };
      flushSync();
      vi.advanceTimersByTime(THREAD_RETURN_QUIET_MS);
      flushSync();
      expect(controller.followKey).not.toHaveBeenCalled();
      expect(mocks.capture).toHaveBeenCalledWith("post_thread_follow_requested", {
        post_id: "post",
        source: "scroll_return",
      });
      list.viewport = { ...list.viewport, bottom: 1190 };
      flushSync();
      vi.advanceTimersByTime(10_000);
      flushSync();
      expect(controller.followKey).not.toHaveBeenCalled();

      if (action === "explicit resume") {
        follow.resume();
        flushSync();
        expect(controller.followingKey).toBe("reply-11");
        return;
      }
      if (action === "scroll away") {
        list.navigationInteraction += 1;
        list.viewport = { top: 400, bottom: 1000, offset: 400, maxOffset: 5000 };
        list.readerScroll = { from: 610, to: 400 };
        flushSync();
      }
      const incoming = {
        ...row("incoming"),
        sortPath: `${rootEventId}${deterministicUlid(3, "incoming")}`,
      };
      list.loadedRows = [...list.loadedRows.slice(0, -1), incoming, row("next", null)];
      flushSync();
      if (action === "new reply") expect(controller.followingKey).toBe("incoming");
      else expect(controller.followKey).not.toHaveBeenCalled();
    },
  );

  it.each([610, 790])("silently re-arms after moving away from the tail to %ipx", (offset) => {
    vi.useFakeTimers();
    const { composer, controller, list } = mount([
      row("root", null),
      ...Array.from({ length: 12 }, (_, index) => row(`reply-${index}`)),
      row("next", null),
    ]);
    composer.open("root");
    flushSync();
    list.navigationInteraction += 1;
    list.followingKey = null;
    controller.followKey.mockClear();
    list.viewport = { top: offset, bottom: offset + 600, offset, maxOffset: 5000 };
    list.readerScroll = { from: 700, to: offset };
    flushSync();
    vi.advanceTimersByTime(THREAD_RETURN_QUIET_MS);
    flushSync();
    expect(controller.followKey).not.toHaveBeenCalled();
    expect(mocks.capture).toHaveBeenCalledWith("post_thread_follow_requested", {
      post_id: "post",
      source: "scroll_return",
    });
    list.loadedRows = [
      ...list.loadedRows.slice(0, -1),
      { ...row("incoming"), sortPath: `${rootEventId}${deterministicUlid(3, "incoming")}` },
      row("next", null),
    ];
    flushSync();
    expect(controller.followingKey).toBe("incoming");
  });

  it.each(["away", "layout", "changed target", "outside return area"])(
    "does not re-follow after %s",
    (reason) => {
      vi.useFakeTimers();
      const { composer, controller, list } = mount([
        row("root", null),
        ...Array.from({ length: 12 }, (_, index) => row(`reply-${index}`)),
        row("next", null),
      ]);
      composer.open("root");
      flushSync();
      list.navigationInteraction += 1;
      list.followingKey = null;
      flushSync();
      controller.followKey.mockClear();
      list.viewport = { top: 650, bottom: 1250, offset: 650, maxOffset: 5000 };
      if (reason === "outside return area") {
        list.viewport = { top: 590, bottom: 1190, offset: 590, maxOffset: 5000 };
        list.readerScroll = { from: 400, to: 590 };
      }
      if (reason === "away") {
        list.viewport = { top: 400, bottom: 1000, offset: 400, maxOffset: 5000 };
        list.readerScroll = { from: 700, to: 400 };
      }
      if (reason === "changed target") list.readerScroll = { from: 400, to: 650 };
      flushSync();
      if (reason === "changed target") composer.restoreTarget("next");
      vi.advanceTimersByTime(THREAD_RETURN_QUIET_MS);
      flushSync();
      expect(controller.followKey).not.toHaveBeenCalled();
    },
  );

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
    expect(controller.followKey).toHaveBeenCalledWith("post-reply");
  });

  it.each([false, true])(
    "keeps post following after a sent reply is deleted behind an event with prior replies: %s",
    (hasReplies) => {
      const event = {
        ...row("resolved", null),
        replyId: null,
        reply: undefined,
        kind: "postResolved",
      } as ConversationEvent;
      const { controller, follow, list } = mount(
        hasReplies ? [row("previous", null), event] : [event],
        true,
      );
      list.viewport = { top: 0, bottom: 600, offset: 0, maxOffset: 300 };
      flushSync();

      follow.created("own");
      flushSync();
      expect(controller.followingKey).toBe("own");
      expect(follow.sentReplyId).toBeUndefined();

      list.loadedRows = [row("own", null), event];
      flushSync();
      list.loadedRows = [event];
      flushSync();
      const incoming = { ...row("incoming", null), sortPath: `${row("own", null).sortPath}Z` };
      list.loadedRows = [event, incoming];
      flushSync();
      expect(controller.followKey).toHaveBeenLastCalledWith("incoming", {
        id: incoming.id,
        sortPath: incoming.sortPath,
      });
    },
  );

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

  it("recovers following after the sent reply is removed", () => {
    const root = row("root", null);
    const previous = row("previous");
    const own = { ...row("own"), sortPath: `${rootEventId}${deterministicUlid(3, "own")}` };
    const incoming = {
      ...row("incoming"),
      sortPath: `${rootEventId}${deterministicUlid(4, "incoming")}`,
    };
    const { composer, controller, follow, list, query } = mount([root, previous], true);
    composer.open("root");
    flushSync();
    follow.created("own", "root");
    list.loadedRows = [root, previous, own];
    query.current = { id: own.id, sortPath: own.sortPath, replyId: "own" };
    query.complete = true;
    flushSync();
    expect(controller.followingKey).toBe("own");
    list.loadedRows = [root, previous];
    query.current = { id: previous.id, sortPath: previous.sortPath, replyId: "previous" };
    flushSync();
    controller.followKey.mockClear();
    list.loadedRows = [root, previous, incoming];
    query.current = { id: incoming.id, sortPath: incoming.sortPath, replyId: "incoming" };
    flushSync();
    expect(controller.followKey).toHaveBeenCalledWith("incoming", expect.anything());
  });

  it("a later selection cancels a pending scroll-return timer", () => {
    vi.useFakeTimers();
    const { composer, controller, list } = mount([
      row("root", null),
      ...Array.from({ length: 12 }, (_, index) => row(`reply-${index}`)),
      row("next", null),
    ]);
    composer.open("root");
    flushSync();
    list.navigationInteraction += 1;
    list.followingKey = null;
    list.viewport = { top: 610, bottom: 1210, offset: 610, maxOffset: 5000 };
    list.readerScroll = { from: 400, to: 610 };
    flushSync();
    mocks.capture.mockClear();
    vi.advanceTimersByTime(100);
    list.navigationInteraction += 1;
    flushSync();
    vi.advanceTimersByTime(100);
    flushSync();
    expect(mocks.capture).not.toHaveBeenCalledWith("post_thread_follow_requested", {
      post_id: "post",
      source: "scroll_return",
    });
    list.loadedRows = [
      ...list.loadedRows.slice(0, -1),
      { ...row("incoming"), sortPath: `${rootEventId}${deterministicUlid(3, "incoming")}` },
      row("next", null),
    ];
    flushSync();
    expect(controller.followingKey).toBeNull();
  });
});
