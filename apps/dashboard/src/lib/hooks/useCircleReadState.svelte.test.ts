import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCircleReadState } from "./useCircleReadState.svelte";

const readStateMock = vi.hoisted(() => ({
  markReadByDeleteKey: vi.fn((args: Record<string, unknown>) => ({
    mutator: "notifications.markReadByDeleteKey",
    args,
  })),
  markAllActivityRead: vi.fn((args: Record<string, unknown>) => ({
    mutator: "teamMember.markAllActivityRead",
    args,
  })),
  mutate: vi.fn(),
  standardErrorHandler: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    notifications: { markReadByDeleteKey: readStateMock.markReadByDeleteKey },
    teamMember: { markAllActivityRead: readStateMock.markAllActivityRead },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: readStateMock.mutate }),
}));

vi.mock("$lib/utils", () => ({ standardErrorHandler: readStateMock.standardErrorHandler }));

const createReadState = ({ isUnread }: { isUnread: boolean }) => {
  const state = $state<{
    isUnread: boolean;
    readState?: ReturnType<typeof useCircleReadState>;
  }>({ isUnread });
  const cleanup = $effect.root(() => {
    state.readState = useCircleReadState(() => ({
      isUnread: state.isUnread,
      teamId: "team-1",
    }));
  });

  flushSync();
  if (state.readState === undefined) throw new Error("Expected circle read state");

  return { cleanup, readState: state.readState };
};

describe("useCircleReadState", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readStateMock.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    });
  });

  it("marks all circle activity and durable notifications read", () => {
    const { cleanup, readState } = createReadState({
      isUnread: true,
    });

    readState.markRead();

    expect(readStateMock.mutate).toHaveBeenCalledWith({
      mutator: "teamMember.markAllActivityRead",
      args: {
        teamId: "team-1",
      },
    });
    expect(readStateMock.mutate).toHaveBeenCalledWith({
      mutator: "notifications.markReadByDeleteKey",
      args: { deleteKey: "team::team-1" },
    });
    cleanup();
  });
});
