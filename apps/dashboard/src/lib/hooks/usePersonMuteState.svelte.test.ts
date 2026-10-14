import type { PersonConversation } from "./usePersonReadState.svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePersonMuteState } from "./usePersonMuteState.svelte";

interface MutationOptions {
  readonly mutator: (args: unknown) => unknown;
  readonly errorMessage: string;
}

const PERSON_ID = "member-2";

const zeroMock = vi.hoisted(() => ({
  mutate: vi.fn(),
  errorMessages: [] as string[],
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    message: {
      mute: (args: unknown) => ({ mutator: "message.mute", args }),
      unmute: (args: unknown) => ({ mutator: "message.unmute", args }),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (options: () => MutationOptions) => {
    zeroMock.errorMessages.push(options().errorMessage);

    return {
      isPending: false,
      isPendingFor: () => false,
      mutate: (args: unknown) => {
        zeroMock.mutate(options().mutator(args));

        return Promise.resolve();
      },
    };
  },
}));

const conversation = (overrides: Partial<PersonConversation> = {}): PersonConversation =>
  ({
    id: "conversation-1",
    fromMemberId: PERSON_ID,
    toMemberId: "member-me",
    lastReadMessageId: null,
    unreadCount: 0,
    messageCount: 3,
    eventCount: 3,
    markedUnreadAt: null,
    notificationsMutedAt: null,
    notificationsMutedUntil: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }) as PersonConversation;

const createPersonMute = (initial: PersonConversation | undefined) => {
  const state = $state<{ conversation: PersonConversation | undefined }>({
    conversation: initial,
  });
  const holder: { mute?: ReturnType<typeof usePersonMuteState> } = {};
  const cleanup = $effect.root(() => {
    holder.mute = usePersonMuteState(() => ({
      personId: PERSON_ID,
      conversation: state.conversation,
    }));
  });

  flushSync();
  const { mute } = holder;
  if (!mute) throw new Error("Expected person mute state");

  return { mute, cleanup, state };
};

describe("usePersonMuteState", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 10_000, toFake: ["setTimeout", "clearTimeout", "Date"] });
    zeroMock.mutate.mockReset();
    zeroMock.errorMessages.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("is ready and unmuted before the two of you have a conversation row", () => {
    const { mute, cleanup } = createPersonMute(undefined);

    expect(mute.isReady).toBe(true);
    expect(mute.isMuted).toBe(false);
    expect(mute.mutedAt).toBeNull();
    expect(mute.mutedUntil).toBeNull();
    cleanup();
  });

  it("unmutes on its own at the end of a timed mute", async () => {
    const { mute, cleanup } = createPersonMute(
      conversation({
        notificationsMutedAt: Date.now(),
        notificationsMutedUntil: Date.now() + 60_000,
      }),
    );

    expect(mute.isMuted).toBe(true);
    expect(mute.mutedUntil).toBe(Date.now() + 60_000);

    await vi.advanceTimersByTimeAsync(59_999);
    flushSync();
    expect(mute.isMuted).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    flushSync();
    expect(mute.isMuted).toBe(false);
    cleanup();
  });

  it("keeps an indefinite mute without an expiry timer", () => {
    const { mute, cleanup } = createPersonMute(conversation({ notificationsMutedAt: Date.now() }));

    expect(mute.isMuted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    cleanup();
  });

  it("sends presets and typed times to message.mute and clears with message.unmute", async () => {
    const { mute, cleanup } = createPersonMute(undefined);
    const until = Date.now() + 3 * 60 * 60 * 1000;

    await mute.setMute({ preset: "one_week" });
    await mute.setMute({ preset: "custom", until });
    await mute.setMute({ preset: null });

    expect(zeroMock.mutate.mock.calls).toEqual([
      [
        {
          mutator: "message.mute",
          args: { fromMemberId: PERSON_ID, conversationId: expect.any(String), preset: "one_week" },
        },
      ],
      [
        {
          mutator: "message.mute",
          args: {
            fromMemberId: PERSON_ID,
            conversationId: expect.any(String),
            preset: "custom",
            until,
          },
        },
      ],
      [{ mutator: "message.unmute", args: { fromMemberId: PERSON_ID } }],
    ]);
    expect(zeroMock.errorMessages).toEqual([
      "Couldn't mute this person. Try again.",
      "Couldn't unmute this person. Try again.",
    ]);
    cleanup();
  });
});
