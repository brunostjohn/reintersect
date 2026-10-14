import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { useConversationAttention } from "./useConversationAttention.svelte";

const CONVERSATION_ID = "conversationone";
const MEMBER_ID = "memberone";
const ATTENTION_KEY = `agentConversation::${CONVERSATION_ID}`;
const SHARE_KEY = `agentConversation::${CONVERSATION_ID}::share::${MEMBER_ID}`;

const mocks = vi.hoisted(() => ({
  beforeNavigate: undefined as (() => void) | undefined,
  clearActiveReadKey: vi.fn(),
  deleteByDeleteKey: vi.fn((args: { deleteKey: string }) => ({ kind: "delete", ...args })),
  markConversationRead: vi.fn((args: unknown) => ({ kind: "markRead", args })),
  markReadByReadKey: vi.fn((args: { readKey: string }) => ({ kind: "readKey", ...args })),
  mutate: vi.fn(),
  setActiveReadKey: vi.fn(),
  tryMutate: vi.fn(),
  zeroAvailable: true,
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: { markConversationRead: mocks.markConversationRead },
    notifications: {
      deleteByDeleteKey: mocks.deleteByDeleteKey,
      markReadByReadKey: mocks.markReadByReadKey,
    },
  },
}));

vi.mock("runed", () => ({ useDebounce: () => vi.fn() }));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({
    mutate: mocks.mutate,
    tryMutate: (request: unknown) => mocks.tryMutate(request),
  }),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: MEMBER_ID }),
}));

vi.mock("$lib/components/notifications/readContext.svelte", () => ({
  useNotificationReadContext: () => ({
    clearActiveReadKey: mocks.clearActiveReadKey,
    setActiveReadKey: mocks.setActiveReadKey,
  }),
}));

vi.mock("$lib/realtimeActivity", () => ({
  useRealtimeActivity: () => ({ registerViewingAgentConversation: () => () => {} }),
}));

vi.mock("$lib/hooks/useWindowFocus.svelte", () => ({ useWindowFocus: () => ({ value: true }) }));

vi.mock("$lib/stores/idle.svelte", () => ({ useIsIdle: () => ({ current: false }) }));
vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => undefined }));

vi.mock("$app/navigation", () => ({
  beforeNavigate: (callback: () => void) => {
    mocks.beforeNavigate = callback;
  },
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

interface MountAttentionOptions {
  lastRespondedAt?: number;
  conversationId?: () => string | undefined;
  opened?: () => boolean;
}

const mountAttention = ({
  lastRespondedAt,
  conversationId = () => CONVERSATION_ID,
  opened = () => false,
}: MountAttentionOptions = {}) =>
  $effect.root(() => {
    useConversationAttention({
      conversation: () => undefined,
      conversationId,
      conversationReady: () => false,
      lastRespondedAt: () => lastRespondedAt,
      opened,
    });
    flushSync();
  });

const readKeyCalls = () =>
  mocks.mutate.mock.calls.filter(([request]) => (request as { kind: string }).kind === "readKey");

beforeEach(() => {
  vi.clearAllMocks();
  mocks.beforeNavigate = undefined;
  mocks.zeroAvailable = true;
  mocks.tryMutate.mockImplementation((request: unknown) =>
    mocks.zeroAvailable ? mocks.mutate(request) : undefined,
  );
});

test("clears the open conversation's notifications by key without reading the inbox", () => {
  const dispose = mountAttention();

  expect(mocks.setActiveReadKey).toHaveBeenCalledWith(ATTENTION_KEY);
  expect(mocks.mutate).toHaveBeenCalledTimes(2);
  expect(mocks.mutate).toHaveBeenCalledWith({ kind: "delete", deleteKey: ATTENTION_KEY });
  expect(mocks.mutate).toHaveBeenCalledWith({ kind: "delete", deleteKey: SHARE_KEY });

  dispose();
  expect(mocks.clearActiveReadKey).toHaveBeenCalledWith(ATTENTION_KEY);
});

test("clears each conversation once as the open conversation changes", () => {
  const open = $state({ id: CONVERSATION_ID });
  const dispose = mountAttention({ conversationId: () => open.id });

  expect(mocks.mutate).toHaveBeenCalledTimes(2);

  flushSync();
  expect(mocks.mutate).toHaveBeenCalledTimes(2);

  open.id = "conversationtwo";
  flushSync();
  expect(mocks.mutate).toHaveBeenCalledTimes(4);
  expect(mocks.mutate).toHaveBeenLastCalledWith({
    kind: "delete",
    deleteKey: `agentConversation::conversationtwo::share::${MEMBER_ID}`,
  });

  dispose();
});

test("leaves Activity alone while the chat is only shown, not opened", () => {
  const dispose = mountAttention();

  expect(readKeyCalls()).toStrictEqual([]);

  dispose();
});

test("applies the open act once the person opens the chat", () => {
  const open = $state({ opened: false });
  const dispose = mountAttention({ opened: () => open.opened });

  expect(readKeyCalls()).toStrictEqual([]);

  open.opened = true;
  flushSync();
  expect(readKeyCalls()).toStrictEqual([[{ kind: "readKey", readKey: ATTENTION_KEY }]]);

  flushSync();
  expect(readKeyCalls()).toHaveLength(1);

  dispose();
});

test("applies the open act before clearing the chat's notifications", () => {
  const dispose = mountAttention({ opened: () => true });

  expect(mocks.mutate.mock.calls.map(([request]) => request)).toStrictEqual([
    { kind: "readKey", readKey: ATTENTION_KEY },
    { kind: "delete", deleteKey: ATTENTION_KEY },
    { kind: "delete", deleteKey: SHARE_KEY },
  ]);

  dispose();
});

test("drops a deferred read marker after Zero teardown", () => {
  const dispose = mountAttention({ lastRespondedAt: 1 });
  mocks.zeroAvailable = false;

  expect(mocks.beforeNavigate).toBeDefined();
  expect(() => mocks.beforeNavigate?.()).not.toThrow();
  expect(mocks.markConversationRead).toHaveBeenCalledWith(
    expect.objectContaining({ conversationId: CONVERSATION_ID }),
  );
  expect(mocks.tryMutate).toHaveBeenCalledOnce();
  expect(mocks.mutate).not.toHaveBeenCalledWith(expect.objectContaining({ kind: "markRead" }));

  dispose();
});
