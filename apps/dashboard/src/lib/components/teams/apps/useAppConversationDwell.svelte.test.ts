import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  APP_CONVERSATION_DWELL_MS,
  useAppConversationDwell,
} from "./useAppConversationDwell.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  startup: undefined as { pending: boolean } | undefined,
}));

vi.mock("@reintersect/zero", () => ({ mutators: { appConversation: { engage: "engage" } } }));
vi.mock("$lib/components/zero", () => ({ useZeroMutation: () => ({ mutate: mocks.mutate }) }));
vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => mocks.startup }));

interface PostState {
  id: string;
  appStreamId: string | null;
  promotedAt: number | null;
}

const state = $state<{ post: PostState }>({
  post: { id: "post-1", appStreamId: "stream-1", promotedAt: null },
});

const visibility = { current: "visible" as DocumentVisibilityState };

const roots: Array<() => void> = [];

const mount = () => {
  roots.push(
    $effect.root(() => {
      useAppConversationDwell(() => state);
    }),
  );
  flushSync();
};

const setVisibility = (next: DocumentVisibilityState) => {
  visibility.current = next;
  document.dispatchEvent(new Event("visibilitychange"));
};

const postCounter = { value: 0 };

const nextPostId = () => {
  postCounter.value += 1;

  return `post-${postCounter.value}`;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility.current);
  mocks.mutate.mockClear();
  mocks.startup = undefined;
  visibility.current = "visible";
  state.post = { id: nextPostId(), appStreamId: "stream-1", promotedAt: null };
});

afterEach(() => {
  for (const cleanup of roots.splice(0)) cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useAppConversationDwell", () => {
  it("starts dwell only after the startup cover is released", () => {
    const startup = $state({ pending: true });
    mocks.startup = startup;
    mount();
    vi.advanceTimersByTime(APP_CONVERSATION_DWELL_MS);
    expect(mocks.mutate).not.toHaveBeenCalled();
    flushSync(() => {
      startup.pending = false;
    });
    vi.advanceTimersByTime(APP_CONVERSATION_DWELL_MS - 1);
    expect(mocks.mutate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(mocks.mutate).toHaveBeenCalledOnce();
  });
  it("engages after 15 seconds on a visible tab", () => {
    mount();

    vi.advanceTimersByTime(APP_CONVERSATION_DWELL_MS - 1);
    expect(mocks.mutate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
      postId: state.post.id,
      signal: "dwell",
    });
  });

  it("does not count time while the tab is hidden", () => {
    visibility.current = "hidden";
    mount();

    vi.advanceTimersByTime(APP_CONVERSATION_DWELL_MS * 2);
    expect(mocks.mutate).not.toHaveBeenCalled();

    setVisibility("visible");
    vi.advanceTimersByTime(10_000);
    setVisibility("hidden");
    vi.advanceTimersByTime(APP_CONVERSATION_DWELL_MS);
    expect(mocks.mutate).not.toHaveBeenCalled();

    setVisibility("visible");
    vi.advanceTimersByTime(5000);
    expect(mocks.mutate).toHaveBeenCalledOnce();
  });

  it("engages a post once per page lifetime", () => {
    const postId = state.post.id;
    mount();

    vi.advanceTimersByTime(APP_CONVERSATION_DWELL_MS);
    setVisibility("hidden");
    setVisibility("visible");
    vi.advanceTimersByTime(APP_CONVERSATION_DWELL_MS);
    for (const cleanup of roots.splice(0)) cleanup();

    state.post = { id: postId, appStreamId: "stream-1", promotedAt: null };
    mount();
    vi.advanceTimersByTime(APP_CONVERSATION_DWELL_MS);

    expect(mocks.mutate).toHaveBeenCalledOnce();
  });

  it("restarts the dwell when the post changes", () => {
    mount();

    vi.advanceTimersByTime(10_000);
    state.post = { id: nextPostId(), appStreamId: "stream-1", promotedAt: null };
    flushSync();
    vi.advanceTimersByTime(10_000);
    expect(mocks.mutate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(5000);
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
      postId: state.post.id,
      signal: "dwell",
    });
  });

  it.each([
    { label: "a promoted app conversation", appStreamId: "stream-1", promotedAt: 1 },
    { label: "an ordinary conversation", appStreamId: null, promotedAt: null },
  ])("does nothing for $label", ({ appStreamId, promotedAt }) => {
    state.post = { id: nextPostId(), appStreamId, promotedAt };
    mount();

    vi.advanceTimersByTime(APP_CONVERSATION_DWELL_MS * 2);
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});
