import type {
  CodingReviewEvent,
  CodingReviewReady,
  CodingReviewResponse,
} from "@reintersect/effect/codingReview";
import type {
  ReviewPatchesRequest,
  ReviewRequest,
  ReviewTransport,
  ReviewWatchListener,
} from "./types.ts";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REVIEW_LIVE_DROP_LIMIT,
  REVIEW_LIVE_REFRESH_SPACING_MS,
  REVIEW_STALE_AFTER_MS,
  ReviewSession,
} from "./reviewSession.svelte";
import {
  REVIEW_STORY_CONTENTS,
  REVIEW_STORY_PATCH,
  storyFileSummary,
  storyHash,
  storyPatchSections,
} from "./reviewStoryFixtures";

const EDITED_PATCH = REVIEW_STORY_PATCH.replace(
  "+import { claudeCodeProviderOptions }",
  "+import { claudeCodeProviderOptions, edited }",
);

const revisionOf = (patch: string) => `revision-${patch.length}`;

const ready = (request: ReviewRequest, patch = REVIEW_STORY_PATCH): CodingReviewReady => ({
  _tag: "Ready",
  repositories: [{ repositoryId: "repo-1", fullName: "acme/app", defaultBranch: "main" }],
  repositoryId: "repo-1",
  scope: request.scope,
  commit: request.commit ?? null,
  head: "feature",
  base: "origin/main",
  commits: [],
  files: storyPatchSections(patch).map(storyFileSummary),
  truncated: false,
  revision: revisionOf(patch),
});

const patchesFrom =
  (current: () => string) =>
  ({ files }: ReviewPatchesRequest) => {
    const sections = new Map(
      storyPatchSections(current()).map((section) => [storyFileSummary(section).path, section]),
    );

    return Promise.resolve({
      _tag: "Patches" as const,
      files: files.map(({ path }) => {
        const section = sections.get(path);

        return section === undefined
          ? { path, hash: null, patch: null, state: "missing" as const }
          : { path, hash: storyHash(section), patch: section, state: "ready" as const };
      }),
    });
  };

interface HarnessOptions {
  readonly review?: ReviewTransport["review"];
  readonly patches?: ReviewTransport["patches"];
}

const harness = ({ review, patches }: HarnessOptions = {}) => {
  const clock = { now: 0 };
  const live: { listener?: ReviewWatchListener; readonly stop: () => void } = { stop: vi.fn() };
  const inputs = $state({ active: false, conversationId: "conversation-1" as string | undefined });
  const transport: ReviewTransport = {
    review: vi.fn(review ?? ((request: ReviewRequest) => Promise.resolve(ready(request)))),
    patches: vi.fn(patches ?? patchesFrom(() => REVIEW_STORY_PATCH)),
    file: vi.fn(({ path }) =>
      Promise.resolve({
        _tag: "Contents" as const,
        ...(REVIEW_STORY_CONTENTS[path] ?? { oldContents: null, newContents: null }),
      }),
    ),
    wake: vi.fn(() => Promise.resolve()),
    watch: vi.fn((_request, listener: ReviewWatchListener) => {
      live.listener = listener;

      return live.stop;
    }),
  };
  const sessions: ReviewSession[] = [];
  const destroy = $effect.root(() => {
    sessions.push(
      new ReviewSession({
        conversationId: () => inputs.conversationId,
        active: () => inputs.active,
        transport,
        now: () => clock.now,
      }),
    );
  });
  const [session] = sessions;

  if (session === undefined) throw new Error("session was not created");

  const emit = (event: CodingReviewEvent) => live.listener?.onEvent(event);
  const advance = async (milliseconds: number) => {
    clock.now += milliseconds;
    await vi.advanceTimersByTimeAsync(milliseconds);
    await settle();
  };

  return { session, inputs, transport, clock, live, emit, advance, destroy };
};

const CHANGED: CodingReviewEvent = { _tag: "Changed", paths: ["src/a.ts"], total: 1, git: false };

afterEach(() => {
  vi.useRealTimers();
});

const settle = async () => {
  flushSync();
  await Promise.resolve();
  await Promise.resolve();
  flushSync();
};

describe("ReviewSession", () => {
  it("loads the branch diff the first time the tab is shown", async () => {
    const { session, inputs, transport, destroy } = harness();

    await settle();

    expect(transport.review).not.toHaveBeenCalled();

    inputs.active = true;
    await settle();

    expect(transport.review).toHaveBeenCalledWith(
      { conversationId: "conversation-1", scope: "branch", known: undefined },
      expect.any(AbortSignal),
    );
    expect(session.status).toBe("ready");
    expect(session.files.map(({ path }) => path.split("/").at(-1))).toStrictEqual([
      "summarize.test.ts",
      "effect.mdx",
      "index.ts",
      "legacyHeaders.ts",
      "providerOptions.ts",
    ]);
    destroy();
  });

  it("refreshes in place, keeps the parsed files when nothing changed and reloads stale views", async () => {
    const { session, inputs, transport, clock, destroy } = harness();

    inputs.active = true;
    await settle();

    const { files } = session;

    session.refresh();

    expect(session.refreshing).toBe(true);
    expect(session.status).toBe("ready");

    await settle();

    expect(session.files).toBe(files);

    inputs.active = false;
    await settle();
    clock.now = REVIEW_STALE_AFTER_MS + 1;
    inputs.active = true;
    await settle();

    expect(transport.review).toHaveBeenCalledTimes(3);
    destroy();
  });

  it("switches scope with a fresh load and reports why the review is unavailable", async () => {
    const { session, inputs, destroy } = harness({
      review: (request) =>
        Promise.resolve(
          request.scope === "commit"
            ? { _tag: "Unavailable", reason: "commitNotFound" }
            : ready(request, ""),
        ),
    });

    inputs.active = true;
    await settle();

    expect(session.files).toStrictEqual([]);

    session.select({ scope: "commit", commit: "abc1234" });

    expect(session.status).toBe("loading");

    await settle();

    expect(session.status).toBe("unavailable");
    expect(session.reason).toBe("commitNotFound");
    destroy();
  });

  it("fails only when nothing is on screen yet", async () => {
    const review = vi
      .fn<ReviewTransport["review"]>()
      .mockImplementationOnce((request) => Promise.resolve(ready(request)))
      .mockRejectedValue(new Error("offline"));
    const { session, inputs, destroy } = harness({ review });

    inputs.active = true;
    await settle();
    session.refresh();
    await settle();

    expect(session.status).toBe("ready");

    session.select({ scope: "staged" });
    await settle();

    expect(session.status).toBe("failed");
    destroy();
  });

  it("loads full file contents for expansion once and caches them", async () => {
    const { session, inputs, transport, destroy } = harness();

    inputs.active = true;
    await settle();

    const [file] = session.files;

    if (file === undefined) throw new Error("missing file");

    const loaded = await session.loadFile(file);

    await session.loadFile(file);

    expect(transport.file).toHaveBeenCalledOnce();
    expect(transport.file).toHaveBeenCalledWith(
      {
        conversationId: "conversation-1",
        scope: "branch",
        commit: undefined,
        repositoryId: "repo-1",
        path: file.path,
        previousPath: undefined,
      },
      expect.any(AbortSignal),
    );
    expect(loaded.newFile.name).toBe(file.path);
    expect(loaded.oldFile?.contents).toBe(REVIEW_STORY_CONTENTS[file.path]?.oldContents);
    destroy();
  });
});

describe("ReviewSession live updates", () => {
  it("watches while the tab is shown and refreshes quietly when the sandbox reports a change", async () => {
    vi.useFakeTimers();

    const patches = [REVIEW_STORY_PATCH, EDITED_PATCH];
    const { session, inputs, transport, live, emit, advance, destroy } = harness({
      review: (request) => Promise.resolve(ready(request, patches.shift() ?? EDITED_PATCH)),
    });

    inputs.active = true;
    await settle();

    expect(transport.watch).toHaveBeenCalledExactlyOnceWith(
      { conversationId: "conversation-1", repositoryId: "repo-1" },
      expect.anything(),
    );

    const before = session.files;

    emit(CHANGED);
    emit(CHANGED);

    expect(session.refreshing).toBe(false);

    await advance(REVIEW_LIVE_REFRESH_SPACING_MS);

    expect(transport.review).toHaveBeenCalledTimes(2);
    expect(transport.review).toHaveBeenLastCalledWith(
      { conversationId: "conversation-1", scope: "branch", known: revisionOf(REVIEW_STORY_PATCH) },
      expect.any(AbortSignal),
    );
    expect(session.files.map(({ path }) => path)).toStrictEqual(before.map(({ path }) => path));
    expect(session.files.filter((file, at) => file !== before[at])).toHaveLength(1);

    inputs.active = false;
    await settle();

    expect(live.stop).toHaveBeenCalledOnce();
    destroy();
  });

  it("fetches patches in batches and refetches only the files whose diff changed", async () => {
    const current = { patch: REVIEW_STORY_PATCH };
    const { session, inputs, transport, destroy } = harness({
      review: (request) => Promise.resolve(ready(request, current.patch)),
      patches: patchesFrom(() => current.patch),
    });

    inputs.active = true;
    await settle();
    session.patches.want(session.files);
    await settle();

    expect(transport.patches).toHaveBeenCalledTimes(1);
    expect(session.files.map((file) => session.patches.get(file)?.kind)).toStrictEqual([
      "ready",
      "ready",
      "ready",
      "ready",
      "ready",
    ]);

    current.patch = EDITED_PATCH;
    session.refresh();
    await settle();
    session.patches.want(session.files);
    await settle();

    expect(transport.patches).toHaveBeenCalledTimes(2);
    expect(vi.mocked(transport.patches).mock.calls[1]?.[0].files).toStrictEqual([
      { path: "apps/background-jobs/src/ai/compaction/summarize.test.ts" },
    ]);
    expect(session.files.every((file) => session.patches.get(file)?.kind === "ready")).toBe(true);
    destroy();
  });

  it("asks again for the patches it could not show once the review reloads", async () => {
    const asleep = { value: true };
    const live = patchesFrom(() => REVIEW_STORY_PATCH);
    const { session, inputs, destroy } = harness({
      review: (request) =>
        Promise.resolve(asleep.value ? { ...ready(request), storedAt: 1 } : ready(request)),
      patches: async (request) => {
        const answer = await live(request);

        return asleep.value
          ? {
              ...answer,
              files: answer.files.map((file) => ({
                ...file,
                patch: null,
                state: "notStored" as const,
              })),
            }
          : answer;
      },
    });
    const kinds = () => session.files.map((file) => session.patches.get(file)?.kind);

    inputs.active = true;
    await settle();
    session.patches.want(session.files);
    await settle();

    expect(new Set(kinds())).toStrictEqual(new Set(["notStored"]));

    asleep.value = false;
    session.refresh();
    await settle();
    await settle();

    expect(new Set(kinds())).toStrictEqual(new Set(["ready"]));
    destroy();
  });

  it("keeps what is on screen when the sandbox answers that nothing changed", async () => {
    vi.useFakeTimers();

    const review = vi
      .fn<ReviewTransport["review"]>()
      .mockImplementationOnce((request) => Promise.resolve(ready(request)))
      .mockResolvedValue({ _tag: "Unchanged", revision: revisionOf(REVIEW_STORY_PATCH) });
    const { session, inputs, emit, advance, destroy } = harness({ review });

    inputs.active = true;
    await settle();

    const { files, data } = session;

    emit({ _tag: "Watching", partial: false });
    await advance(REVIEW_LIVE_REFRESH_SPACING_MS);

    expect(review).toHaveBeenCalledTimes(2);
    expect(session.status).toBe("ready");
    expect(session.files).toBe(files);
    expect(session.data).toBe(data);
    destroy();
  });

  it("shows the changes kept while the sandbox sleeps without watching it, then reads live after a wake", async () => {
    const answers: Array<CodingReviewResponse> = [];
    const { session, inputs, transport, clock, destroy } = harness({
      review: (request) => Promise.resolve(answers.shift() ?? ready(request)),
    });

    answers.push({
      ...ready({ conversationId: "conversation-1", scope: "branch" }),
      storedAt: 1000,
    });
    inputs.active = true;
    await settle();

    expect(session.status).toBe("ready");
    expect(session.data?.storedAt).toBe(1000);
    expect(transport.watch).not.toHaveBeenCalled();

    const kept = session.files;

    clock.now += REVIEW_STALE_AFTER_MS + 1;
    session.refresh();
    await settle();

    expect(transport.review).toHaveBeenLastCalledWith(
      { conversationId: "conversation-1", scope: "branch", known: undefined },
      expect.any(AbortSignal),
    );
    expect(session.data?.storedAt).toBeUndefined();
    expect(session.files).toStrictEqual(kept);
    expect(transport.watch).toHaveBeenCalledOnce();
    destroy();
  });

  it("runs one diff at a time and folds changes that arrive meanwhile into one more", async () => {
    vi.useFakeTimers();

    const pending: Array<() => void> = [];
    const asked: Array<ReviewRequest> = [];
    const review = vi.fn<ReviewTransport["review"]>((request) => {
      asked.push(request);

      return asked.length === 1
        ? Promise.resolve(ready(request))
        : new Promise((resolve) => {
            pending.push(() => resolve(ready(request, EDITED_PATCH)));
          });
    });
    const { inputs, emit, advance, destroy } = harness({ review });

    inputs.active = true;
    await settle();

    emit(CHANGED);
    await advance(REVIEW_LIVE_REFRESH_SPACING_MS);

    expect(review).toHaveBeenCalledTimes(2);

    emit(CHANGED);
    emit(CHANGED);
    emit(CHANGED);
    await advance(REVIEW_LIVE_REFRESH_SPACING_MS * 3);

    expect(review).toHaveBeenCalledTimes(2);

    pending.shift()?.();
    await settle();
    await advance(REVIEW_LIVE_REFRESH_SPACING_MS);

    expect(review).toHaveBeenCalledTimes(3);
    destroy();
  });

  it("ignores working tree edits while a commit or the staged changes are shown", async () => {
    vi.useFakeTimers();

    const { session, inputs, transport, emit, advance, destroy } = harness();

    inputs.active = true;
    await settle();
    session.select({ scope: "staged" });
    await settle();

    emit(CHANGED);
    await advance(REVIEW_LIVE_REFRESH_SPACING_MS);

    expect(transport.review).toHaveBeenCalledTimes(2);

    emit({ _tag: "Changed", paths: [], total: 0, git: true });
    await advance(REVIEW_LIVE_REFRESH_SPACING_MS);

    expect(transport.review).toHaveBeenCalledTimes(3);
    expect(transport.watch).toHaveBeenCalledOnce();
    destroy();
  });

  it("stops watching when the sandbox cannot be watched or the stream keeps dropping", async () => {
    vi.useFakeTimers();

    const loads = { count: 0 };
    const asleep = harness({
      review: (request) => {
        loads.count += 1;

        return Promise.resolve(
          loads.count === 1 ? ready(request) : { _tag: "Unavailable", reason: "sandboxNotRunning" },
        );
      },
    });

    asleep.inputs.active = true;
    await settle();
    asleep.emit({ _tag: "Unavailable", reason: "sandboxNotRunning" });
    await settle();

    expect(asleep.live.stop).toHaveBeenCalled();
    expect(asleep.session.status).toBe("unavailable");
    expect(asleep.session.reason).toBe("sandboxNotRunning");
    asleep.destroy();

    const busy = harness();

    busy.inputs.active = true;
    await settle();
    busy.emit({ _tag: "Unavailable", reason: "busy" });
    await settle();

    expect(busy.live.stop).toHaveBeenCalledOnce();
    expect(busy.transport.review).toHaveBeenCalledOnce();
    expect(busy.session.status).toBe("ready");
    busy.destroy();

    const dropping = harness();

    dropping.inputs.active = true;
    await settle();

    for (const _drop of Array.from({ length: REVIEW_LIVE_DROP_LIMIT - 1 })) {
      dropping.live.listener?.onDrop();
    }

    expect(dropping.live.stop).not.toHaveBeenCalled();

    dropping.emit({ _tag: "Watching", partial: false });

    for (const _drop of Array.from({ length: REVIEW_LIVE_DROP_LIMIT })) {
      dropping.live.listener?.onDrop();
    }

    expect(dropping.live.stop).toHaveBeenCalledOnce();
    dropping.destroy();
  });
});
