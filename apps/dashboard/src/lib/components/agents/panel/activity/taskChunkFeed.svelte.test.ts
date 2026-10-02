import type { TaskChunkCallbacks, TaskChunkStream } from "./types.ts";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { TaskChunkFeed } from "./taskChunkFeed.svelte";

interface FakeStream {
  readonly stream: TaskChunkStream<number>;
  readonly follow: ReturnType<typeof vi.fn>;
  readonly stop: ReturnType<typeof vi.fn>;
  readonly emit: () => TaskChunkCallbacks<number>;
}

const fakeStream = (key: string): FakeStream => {
  const follow = vi.fn();
  const stop = vi.fn();
  const opened: TaskChunkCallbacks<number>[] = [];

  return {
    stream: {
      key,
      transport: (callbacks) => {
        opened.push(callbacks);

        return { follow, stop };
      },
    },
    follow,
    stop,
    emit: () => {
      const callbacks = opened.at(-1);

      if (!callbacks) throw new Error(`${key} was never opened`);

      return callbacks;
    },
  };
};

const setup = (initial: FakeStream) => {
  const inputs = $state({ stream: initial as FakeStream | undefined, live: true });
  const feeds: TaskChunkFeed<number>[] = [];
  const destroy = $effect.root(() => {
    feeds.push(
      new TaskChunkFeed<number>({
        stream: () => inputs.stream?.stream,
        live: () => inputs.live,
      }),
    );
  });
  flushSync();

  const [feed] = feeds;
  if (!feed) throw new Error("feed was not created");

  return { feed, inputs, destroy };
};

describe("TaskChunkFeed", () => {
  it("appends pages and reports when the first read finishes", () => {
    const first = fakeStream("task-1");
    const { feed, destroy } = setup(first);

    expect(first.follow).toHaveBeenLastCalledWith(true);
    expect(feed.loaded).toBe(false);

    first.emit().onChunks([1, 2]);
    first.emit().onChunks([3]);
    first.emit().onRead();

    expect(feed.chunks).toStrictEqual([1, 2, 3]);
    expect(feed.loaded).toBe(true);
    destroy();
    feed.dispose();
  });

  it("stops polling when the task settles and resumes when it runs again", () => {
    const first = fakeStream("task-1");
    const { feed, inputs, destroy } = setup(first);

    inputs.live = false;
    flushSync();

    expect(first.follow).toHaveBeenLastCalledWith(false);

    inputs.live = true;
    flushSync();

    expect(first.follow).toHaveBeenLastCalledWith(true);
    destroy();
    feed.dispose();
  });

  it("starts over for another task and ignores the old one", () => {
    const first = fakeStream("task-1");
    const second = fakeStream("task-2");
    const { feed, inputs, destroy } = setup(first);
    const stale = first.emit();

    first.emit().onChunks([1]);
    inputs.stream = second;
    flushSync();
    stale.onChunks([99]);
    stale.onMissing();

    expect(first.stop).toHaveBeenCalledTimes(1);
    expect(feed.chunks).toStrictEqual([]);
    expect(feed.missing).toBe(false);

    second.emit().onChunks([5]);

    expect(feed.chunks).toStrictEqual([5]);
    destroy();
    feed.dispose();
    expect(second.stop).toHaveBeenCalledTimes(1);
  });

  it("clears a failure and asks the transport to read again", () => {
    const first = fakeStream("task-1");
    const { feed, destroy } = setup(first);

    first.emit().onFailed();

    expect(feed.failed).toBe(true);

    feed.retry();

    expect(feed.failed).toBe(false);
    expect(first.follow).toHaveBeenCalledTimes(2);
    destroy();
    feed.dispose();
  });
});
