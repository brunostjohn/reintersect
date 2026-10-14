import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCircleReadState } from "./useCircleReadState.svelte";

const readStateMock = vi.hoisted(() => ({
  markAllActivityRead: vi.fn((args: Record<string, unknown>) => ({
    mutator: "teamMember.markAllActivityRead",
    args,
  })),
  markChatRead: vi.fn((args: Record<string, unknown>) => ({
    mutator: "circleChat.markRead",
    args,
  })),
  mutate: vi.fn(),
  standardErrorHandler: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    teamMember: { markAllActivityRead: readStateMock.markAllActivityRead },
    circleChat: { markRead: readStateMock.markChatRead },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: readStateMock.mutate }),
}));

vi.mock("$lib/utils", () => ({ standardErrorHandler: readStateMock.standardErrorHandler }));

interface ReadStateOptions {
  readonly isUnread: boolean;
  readonly chatEntryId?: string | null;
}

const createReadState = ({ isUnread, chatEntryId = null }: ReadStateOptions) => {
  const state = $state<{
    isUnread: boolean;
    readState?: ReturnType<typeof useCircleReadState>;
  }>({ isUnread });
  const cleanup = $effect.root(() => {
    state.readState = useCircleReadState(() => ({
      isUnread: state.isUnread,
      teamId: "team-1",
      chatEntryId,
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

  it("marks all circle activity and durable notifications read together", () => {
    const { cleanup, readState } = createReadState({
      isUnread: true,
    });

    readState.markRead();

    expect(readStateMock.mutate).toHaveBeenCalledExactlyOnceWith({
      mutator: "teamMember.markAllActivityRead",
      args: {
        teamId: "team-1",
      },
    });
    cleanup();
  });

  it("also reads a chat circle's chat up to its latest entry", () => {
    const { cleanup, readState } = createReadState({ isUnread: true, chatEntryId: "entry-9" });

    readState.markRead();

    expect(readStateMock.mutate.mock.calls.map(([call]) => call)).toStrictEqual([
      { mutator: "teamMember.markAllActivityRead", args: { teamId: "team-1" } },
      { mutator: "circleChat.markRead", args: { teamId: "team-1", entryId: "entry-9" } },
    ]);
    cleanup();
  });
});
