import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MARK_READ_DEBOUNCE_MS } from "$lib/components/circleChat/chat/chatReadState.svelte";
import DmReadStateHarness from "./DmReadStateHarness.test.svelte";

interface ConversationRow {
  readonly unreadCount: number;
}

const mocks = vi.hoisted(() => {
  const conversation: { current: ConversationRow | undefined } = { current: undefined };

  return { mutate: vi.fn(() => Promise.resolve()), conversation };
});

vi.mock("@reintersect/zero", () => ({ mutators: {}, queries: {} }));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ mutate: mocks.mutate }),
  useZeroQuery: () => ({
    complete: true,
    get current() {
      return mocks.conversation.current;
    },
  }),
}));

vi.mock("$lib/stores/idle.svelte", () => ({ useIsIdle: () => ({ current: false }) }));

const mountHarness = (initialPartnerId: string) => {
  const harness = mount(DmReadStateHarness, {
    props: { initialPartnerId },
    target: document.body,
  });
  flushSync();

  return harness;
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  mocks.conversation.current = undefined;
  document.body.replaceChildren();
});

describe("useDmReadState", () => {
  it("flushes a pending mark on destroy for the partner captured when it was requested", async () => {
    const harness = mountHarness("member-alex");

    harness.markLatestRead();
    harness.setPartnerId("member-blake");
    flushSync();
    await unmount(harness);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate).toHaveBeenCalledWith({ fromMemberId: "member-alex" });
  });

  it("marks read on open with nothing unread", async () => {
    mocks.conversation.current = { unreadCount: 0 };
    const harness = mountHarness("member-alex");

    harness.markLatestRead();
    await vi.advanceTimersByTimeAsync(MARK_READ_DEBOUNCE_MS);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate).toHaveBeenCalledWith({ fromMemberId: "member-alex" });

    await unmount(harness);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });

  it("marks nothing on destroy when no mark is pending", async () => {
    const harness = mountHarness("member-alex");

    await unmount(harness);

    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("debounces repeated requests into one mark for the last captured partner", async () => {
    const harness = mountHarness("member-alex");

    harness.markLatestRead();
    harness.setPartnerId("member-blake");
    flushSync();
    harness.markLatestRead();
    await vi.advanceTimersByTimeAsync(MARK_READ_DEBOUNCE_MS);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate).toHaveBeenCalledWith({ fromMemberId: "member-blake" });

    await unmount(harness);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });
});
