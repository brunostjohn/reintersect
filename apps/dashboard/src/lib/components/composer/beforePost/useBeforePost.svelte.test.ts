import type { SearchSettled } from "@reintersect/backend/schema";
import { Effect } from "effect";
import { flushSync } from "svelte";
import { afterEach, assert, beforeEach, describe, expect, it, vi } from "vitest";
import { BEFORE_POST_IDLE_MS } from "./draftQuery";
import { useBeforePost } from "./useBeforePost.svelte";

const TITLE = "Where should billing live, now that invoicing moved?";
const TITLE_QUERY = "where should billing live now that invoicing moved";
const RETYPED_TITLE = "where should BILLING live now that invoicing moved";
const TITLE_PLUS_TWO = "Where should billing live, now that invoicing moved? Plus dunning";
const TITLE_PLUS_THREE =
  "Where should billing live, now that invoicing moved? Plus dunning ownership";
const TITLE_PLUS_THREE_QUERY = `${TITLE_QUERY} plus dunning ownership`;
const OTHER_TITLE = "Who reviews the onboarding checklist every quarter";
const SHORT_CONTENT = "We keep arguing about who owns invoicing and dunning emails.";
const CONTENT = "We keep arguing about who owns invoicing, dunning, and the pricing page.";
const DRAFT_QUERY = `${TITLE_QUERY} we keep arguing about who owns invoicing dunning and the pricing page`;

const mocks = vi.hoisted(() => ({ searchSettled: vi.fn() }));

vi.mock("$lib/effect", async () => {
  const { Effect: effect } = await import("effect");

  return {
    APIClient: effect.succeed({ Search: { searchSettled: mocks.searchSettled } }),
    ReintersectClientRuntime: { runPromise: effect.runPromise },
  };
});

const settledFor = (query: string): SearchSettled => ({
  decisions: [
    {
      kind: "decision",
      decisionId: "decision-1",
      postId: "post-9",
      teamSlug: "platform",
      title: `Billing sits with platform, asked as ${query}`,
      permalink: "/circles/platform/conversation/post-9",
    },
  ],
  owners: [
    {
      memberId: "member-1",
      name: "Nadia Ali",
      fact: "Owns billing and invoicing",
      memoryId: "memory-1",
    },
  ],
});

const onlyTitleSettles = ({ payload }: { payload: { query: string } }) =>
  payload.query === TITLE_QUERY ? Effect.succeed(settledFor(payload.query)) : Effect.void;

interface MountOptions {
  content?: string;
  enabled?: boolean;
  focused?: boolean;
  title?: string;
}

const mountStore = (initial: MountOptions = {}) => {
  const inputs = $state({
    content: initial.content ?? "",
    enabled: initial.enabled ?? true,
    focused: initial.focused ?? false,
    title: initial.title ?? "",
  });
  const holder: { store?: ReturnType<typeof useBeforePost> } = {};
  const cleanup = $effect.root(() => {
    holder.store = useBeforePost({
      enabled: () => inputs.enabled,
      title: () => inputs.title,
      content: () => inputs.content,
      titleFocused: () => inputs.focused,
    });
  });

  flushSync();
  assert(holder.store);

  return { cleanup, inputs, store: holder.store };
};

const settle = async (wait = BEFORE_POST_IDLE_MS) => {
  await vi.advanceTimersByTimeAsync(wait);
  flushSync();
  await vi.advanceTimersByTimeAsync(0);
  flushSync();
  await vi.advanceTimersByTimeAsync(0);
  flushSync();
};

const askedQueries = () => mocks.searchSettled.mock.calls.map(([request]) => request.payload.query);

beforeEach(() => {
  vi.useFakeTimers();
  mocks.searchSettled.mockImplementation(({ payload }: { payload: { query: string } }) =>
    Effect.succeed(settledFor(payload.query)),
  );
});

afterEach(() => {
  vi.useRealTimers();
  mocks.searchSettled.mockReset();
});

describe("useBeforePost", () => {
  it("never asks about a draft of fewer than six words", async () => {
    const mounted = mountStore();

    mounted.inputs.title = "Billing owns invoicing";
    flushSync();
    await settle();

    expect(mocks.searchSettled).not.toHaveBeenCalled();
    expect(mounted.store.state).toBe("hidden");
    mounted.cleanup();
  });

  it("never asks while the feature is off", async () => {
    const mounted = mountStore({ enabled: false });

    mounted.inputs.title = TITLE;
    mounted.inputs.content = CONTENT;
    flushSync();
    await settle();

    expect(mocks.searchSettled).not.toHaveBeenCalled();
    expect(mounted.store.state).toBe("hidden");
    mounted.cleanup();
  });

  it("asks the canonical draft as soon as the title reaches six words", async () => {
    const mounted = mountStore();

    mounted.inputs.title = TITLE;
    flushSync();
    expect(mocks.searchSettled).not.toHaveBeenCalled();

    await settle();

    expect(mocks.searchSettled).toHaveBeenCalledExactlyOnceWith({
      payload: { query: TITLE_QUERY },
    });
    expect(mounted.store.state).toBe("populated");
    expect(mounted.store.query).toBe(TITLE_QUERY);
    expect(mounted.store.settled?.owners[0].name).toBe("Nadia Ali");
    mounted.cleanup();
  });

  it("ignores a body under twelve words and joins it at twelve", async () => {
    const mounted = mountStore();

    mounted.inputs.title = TITLE;
    mounted.inputs.content = SHORT_CONTENT;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY]);

    mounted.inputs.content = CONTENT;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY, DRAFT_QUERY]);
    mounted.cleanup();
  });

  it("asks nothing again when an edit changes no word", async () => {
    const mounted = mountStore();

    mounted.inputs.title = TITLE;
    flushSync();
    await settle();

    mounted.inputs.title = RETYPED_TITLE;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY]);
    expect(mounted.store.state).toBe("populated");
    mounted.cleanup();
  });

  it("waits for three changed words before asking again", async () => {
    const mounted = mountStore();

    mounted.inputs.title = TITLE;
    flushSync();
    await settle();

    mounted.inputs.title = TITLE_PLUS_TWO;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY]);
    expect(mounted.store.state).toBe("populated");
    expect(mounted.store.query).toBe(TITLE_QUERY);

    mounted.inputs.title = TITLE_PLUS_THREE;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY, TITLE_PLUS_THREE_QUERY]);
    mounted.cleanup();
  });

  it("answers a query it already asked from the cache", async () => {
    const mounted = mountStore();

    mounted.inputs.title = TITLE;
    flushSync();
    await settle();

    mounted.inputs.title = TITLE_PLUS_THREE;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY, TITLE_PLUS_THREE_QUERY]);

    mounted.inputs.title = TITLE;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY, TITLE_PLUS_THREE_QUERY]);
    expect(mounted.store.state).toBe("populated");
    expect(mounted.store.query).toBe(TITLE_QUERY);
    mounted.cleanup();
  });

  it("asks at once when the title loses focus with a pending query", async () => {
    const mounted = mountStore({ focused: true });

    mounted.inputs.title = TITLE;
    flushSync();
    await vi.advanceTimersByTimeAsync(BEFORE_POST_IDLE_MS - 200);
    flushSync();

    expect(mocks.searchSettled).not.toHaveBeenCalled();

    mounted.inputs.focused = false;
    flushSync();
    await settle(0);

    expect(askedQueries()).toEqual([TITLE_QUERY]);
    expect(mounted.store.state).toBe("populated");
    mounted.cleanup();
  });

  it("keeps what is settled when the next answer is empty", async () => {
    mocks.searchSettled.mockImplementation(onlyTitleSettles);
    const mounted = mountStore();

    mounted.inputs.title = TITLE;
    flushSync();
    await settle();

    mounted.inputs.content = CONTENT;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY, DRAFT_QUERY]);
    expect(mounted.store.state).toBe("populated");
    expect(mounted.store.query).toBe(TITLE_QUERY);
    expect(mounted.store.settled?.decisions[0].title).toContain(TITLE_QUERY);
    mounted.cleanup();
  });

  it("clears what is settled once the title reads as another draft", async () => {
    mocks.searchSettled.mockImplementation(onlyTitleSettles);
    const mounted = mountStore();

    mounted.inputs.title = TITLE;
    flushSync();
    await settle();

    expect(mounted.store.state).toBe("populated");

    mounted.inputs.title = OTHER_TITLE;
    flushSync();
    await settle();

    expect(mounted.store.state).toBe("hidden");
    expect(mounted.store.settled).toBeNull();
    mounted.cleanup();
  });

  it("keeps what is settled on screen while the next answer is read", async () => {
    mocks.searchSettled.mockImplementation(({ payload }: { payload: { query: string } }) =>
      payload.query === TITLE_QUERY ? Effect.succeed(settledFor(payload.query)) : Effect.never,
    );
    const mounted = mountStore();

    mounted.inputs.title = TITLE;
    flushSync();
    await settle();

    mounted.inputs.content = CONTENT;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY, DRAFT_QUERY]);
    expect(mounted.store.state).toBe("populated");
    expect(mounted.store.query).toBe(TITLE_QUERY);
    mounted.cleanup();
  });

  it("stays dismissed for the rest of the draft", async () => {
    const mounted = mountStore();

    mounted.inputs.title = TITLE;
    flushSync();
    await settle();

    expect(mounted.store.state).toBe("populated");

    mounted.store.dismiss();
    flushSync();

    expect(mounted.store.state).toBe("hidden");

    mounted.inputs.content = CONTENT;
    flushSync();
    await settle();

    expect(askedQueries()).toEqual([TITLE_QUERY]);
    expect(mounted.store.state).toBe("hidden");
    mounted.cleanup();
  });
});
