import type { CircleChatStreamRow } from "@reintersect/zero";
import type { TeamHeadSource, TeamMemberReadStateSource } from "@reintersect/zero/helpers";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChatReadStateHarness from "./ChatReadStateHarness.test.svelte";
import { MARK_READ_DEBOUNCE_MS } from "./chatReadState.svelte";

interface MembershipRow extends TeamMemberReadStateSource {
  readonly team: TeamHeadSource | undefined;
}

interface MembershipView {
  current: MembershipRow | undefined;
  readonly complete: boolean;
}

const mocks = vi.hoisted(() => {
  const membership: MembershipView = { complete: true, current: undefined };

  return { membership, mutate: vi.fn(() => Promise.resolve()) };
});

vi.mock("@reintersect/zero", () => ({ mutators: {}, queries: {} }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-viewer" }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ mutate: mocks.mutate }),
  useZeroQuery: () => mocks.membership,
}));

vi.mock("$lib/stores/idle.svelte", () => ({ useIsIdle: () => ({ current: false }) }));

const entry = (id: string) => ({ id }) as CircleChatStreamRow;

const membershipRow = (chatReadEntryId: string): MembershipRow => ({
  legacyChatReadEntryId: null,
  legacyLastSeenActivityId: null,
  readState: { id: "team-member-1", chatReadEntryId, lastSeenActivityId: null, updatedAt: 0 },
  team: undefined,
});

const mountHarness = (initialRows: ReadonlyArray<CircleChatStreamRow>) => {
  const harness = mount(ChatReadStateHarness, {
    props: { initialTeamId: "team-launch", initialRows },
    target: document.body,
  });
  flushSync();

  return harness;
};

beforeEach(() => {
  vi.useFakeTimers();
  mocks.membership.current = undefined;
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("useChatReadState", () => {
  it("flushes a pending mark on destroy for the circle and entry captured when it was requested", async () => {
    const harness = mountHarness([entry("entry-1")]);

    harness.markLatestRead();
    harness.setTeamId("team-design");
    harness.setRows([entry("entry-9")]);
    flushSync();
    await unmount(harness);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate).toHaveBeenCalledWith({ teamId: "team-launch", entryId: "entry-1" });
  });

  it("marks nothing on destroy when no mark is pending", async () => {
    const harness = mountHarness([entry("entry-1")]);

    await unmount(harness);

    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("debounces repeated requests into one mark for the last captured entry", async () => {
    const harness = mountHarness([entry("entry-1")]);

    harness.markLatestRead();
    harness.setRows([entry("entry-1"), entry("entry-2")]);
    flushSync();
    harness.markLatestRead();
    await vi.advanceTimersByTimeAsync(MARK_READ_DEBOUNCE_MS);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate).toHaveBeenCalledWith({ teamId: "team-launch", entryId: "entry-2" });

    await unmount(harness);

    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });

  it("schedules nothing when the latest entry is already read", async () => {
    mocks.membership.current = membershipRow("entry-2");
    const harness = mountHarness([entry("entry-1"), entry("entry-2")]);

    harness.markLatestRead();
    await unmount(harness);

    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("reads the read-through point from the legacy column when the member has no read-state row", async () => {
    mocks.membership.current = {
      ...membershipRow("entry-1"),
      legacyChatReadEntryId: "entry-2",
      readState: null,
    };
    const harness = mountHarness([entry("entry-1"), entry("entry-2")]);

    harness.markLatestRead();
    await unmount(harness);

    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});
