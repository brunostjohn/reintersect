import type { AppLogReleaseRow } from "./appLogRelease.svelte";
import { flushSync } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { describe, expect, it } from "vitest";
import { AppLogRelease, movedThreadIds } from "./appLogRelease.svelte";

const moved = (id: string, postId: string): AppLogReleaseRow => ({
  id,
  postId,
  post: { promotedAt: 1 },
});

const topic = (id: string, postId: string): AppLogReleaseRow => ({
  id,
  postId,
  post: { promotedAt: null },
});

const mountRelease = (initial: ReadonlyArray<AppLogReleaseRow>) => {
  const state = $state({ rows: initial });
  const settled = new SvelteSet<string>();
  const holder: { release?: AppLogRelease } = {};
  const cleanup = $effect.root(() => {
    holder.release = new AppLogRelease(() => ({
      rows: state.rows,
      settled: (postId) => settled.has(postId),
    }));
  });

  flushSync();
  if (!holder.release) throw new Error("Expected the release");

  return { cleanup, release: holder.release, settled, state };
};

describe("movedThreadIds", () => {
  it("lists each moved thread once and skips topics that never became conversations", () => {
    expect(
      movedThreadIds([
        moved("e1", "post-a"),
        topic("e2", "post-b"),
        moved("e3", "post-a"),
        moved("e4", "post-c"),
      ]),
    ).toStrictEqual(["post-a", "post-c"]);
  });
});

describe("AppLogRelease", () => {
  it("shows topics straight away, since they never wait on a card", () => {
    const { cleanup, release } = mountRelease([topic("e1", "post-a"), topic("e2", "post-b")]);

    expect(release.held.size).toBe(0);
    cleanup();
  });

  it("holds a page as one unit until every moved thread in it has its card", () => {
    const { cleanup, release, settled } = mountRelease([
      moved("e1", "post-a"),
      topic("e2", "post-b"),
      moved("e3", "post-c"),
    ]);

    expect([...release.held]).toStrictEqual(["e1", "e2", "e3"]);

    settled.add("post-a");
    flushSync();
    expect([...release.held]).toStrictEqual(["e1", "e2", "e3"]);

    settled.add("post-c");
    flushSync();
    expect(release.held.size).toBe(0);
    cleanup();
  });

  it("holds only the rows that arrive later, never the ones already shown", () => {
    const { cleanup, release, settled, state } = mountRelease([moved("e1", "post-a")]);

    settled.add("post-a");
    flushSync();
    state.rows = [...state.rows, topic("e2", "post-b"), moved("e3", "post-c")];
    flushSync();

    expect([...release.held]).toStrictEqual(["e2", "e3"]);

    settled.add("post-c");
    flushSync();
    expect(release.held.size).toBe(0);
    cleanup();
  });
});
