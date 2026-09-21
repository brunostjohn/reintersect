import type { TypingScope } from "@reintersect/effect/schema";
import { flushSync } from "svelte";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { useTyping } from "./useTyping.svelte";

const auth = vi.hoisted(() => ({
  current: undefined as { readonly memberId: string } | undefined,
}));
const activity = vi.hoisted(() => ({ useRealtimeActivity: vi.fn() }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => auth.current,
}));
vi.mock("$lib/realtimeActivity", () => activity);

const postScope = (postId: string): TypingScope => ({ kind: "post", postId });

const createTyping = (initialScope: TypingScope | null) => {
  const authState = $state({ memberId: "member-1" });
  auth.current = {
    get memberId() {
      return authState.memberId;
    },
  };
  const state = $state<{ scope: TypingScope | null; typing?: ReturnType<typeof useTyping> }>({
    scope: initialScope,
  });
  const registrations: Array<{
    scope: TypingScope;
    memberId: string;
    unregister: ReturnType<typeof vi.fn>;
  }> = [];
  const store = {
    getTypers: vi.fn(() => [] as string[]),
    pulseTyping: vi.fn(),
    stopTyping: vi.fn(),
    registerTypingScope: vi.fn((scope: TypingScope, memberId: string) => {
      const unregister = vi.fn();
      registrations.push({ scope, memberId, unregister });
      return unregister;
    }),
  };
  activity.useRealtimeActivity.mockReturnValue(store);

  const cleanup = $effect.root(() => {
    state.typing = useTyping(() => state.scope);
  });
  onTestFinished(cleanup);
  flushSync();

  if (!state.typing) throw new Error("Expected typing hook");

  return { authState, cleanup, registrations, state, store };
};

describe("useTyping", () => {
  it("keeps the registration when a same-scope object is replaced", () => {
    const harness = createTyping(postScope("post-1"));

    harness.state.scope = postScope("post-1");
    flushSync();

    expect(harness.store.registerTypingScope).toHaveBeenCalledOnce();
    expect(harness.store.stopTyping).not.toHaveBeenCalled();
    expect(harness.registrations[0]?.unregister).not.toHaveBeenCalled();
  });

  it("cleans up the old registration when the scope changes", () => {
    const harness = createTyping(postScope("post-1"));

    harness.state.scope = postScope("post-2");
    flushSync();

    expect(harness.store.registerTypingScope).toHaveBeenCalledTimes(2);
    expect(harness.store.stopTyping).toHaveBeenCalledExactlyOnceWith(
      harness.registrations[0]?.scope,
      "member-1",
    );
    expect(harness.registrations[0]?.unregister).toHaveBeenCalledOnce();
    expect(harness.registrations[1]?.scope).toEqual(postScope("post-2"));
  });

  it("cleans up the registration when the scope disappears", () => {
    const harness = createTyping(postScope("post-1"));

    harness.state.scope = null;
    flushSync();

    expect(harness.store.registerTypingScope).toHaveBeenCalledOnce();
    expect(harness.store.stopTyping).toHaveBeenCalledExactlyOnceWith(
      harness.registrations[0]?.scope,
      "member-1",
    );
    expect(harness.registrations[0]?.unregister).toHaveBeenCalledOnce();
  });

  it("re-registers when the member identity changes", () => {
    const harness = createTyping(postScope("post-1"));

    harness.authState.memberId = "member-2";
    flushSync();

    expect(harness.store.registerTypingScope).toHaveBeenCalledTimes(2);
    expect(harness.store.stopTyping).toHaveBeenCalledExactlyOnceWith(
      harness.registrations[0]?.scope,
      "member-1",
    );
    expect(harness.registrations[1]?.memberId).toBe("member-2");
  });

  it("cleans up the captured registration when disposed", () => {
    const harness = createTyping(postScope("post-1"));

    harness.cleanup();

    expect(harness.store.stopTyping).toHaveBeenCalledExactlyOnceWith(
      harness.registrations[0]?.scope,
      "member-1",
    );
    expect(harness.registrations[0]?.unregister).toHaveBeenCalledOnce();
  });
});
