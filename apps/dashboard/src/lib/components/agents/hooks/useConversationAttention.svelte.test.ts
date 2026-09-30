import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { useConversationAttention } from "./useConversationAttention.svelte";

const CONVERSATION_ID = "conversationone";
const MEMBER_ID = "memberone";
const ATTENTION_KEY = `agentConversation::${CONVERSATION_ID}`;
const SHARE_KEY = `agentConversation::${CONVERSATION_ID}::share::${MEMBER_ID}`;

interface InboxRow {
  deleteKeys: string[];
}

const mocks = vi.hoisted(() => ({
  beforeNavigate: undefined as (() => void) | undefined,
  clearActiveReadKey: vi.fn(),
  deleteByDeleteKey: vi.fn((args: { deleteKey: string }) => ({ kind: "delete", ...args })),
  getInboxRows: () => [] as InboxRow[],
  markConversationRead: vi.fn((args: unknown) => ({ kind: "markRead", args })),
  mutate: vi.fn(),
  notificationsListQuery: vi.fn((args: unknown) => ({ kind: "notifications", args })),
  setActiveReadKey: vi.fn(),
  tryMutate: vi.fn(),
  zeroAvailable: true,
}));

vi.mock("@reintersect/zero", () => ({
  mutators: {
    ai: { markConversationRead: mocks.markConversationRead },
    notifications: { deleteByDeleteKey: mocks.deleteByDeleteKey },
  },
  queries: { notifications: { list: mocks.notificationsListQuery } },
}));

vi.mock("runed", () => ({ useDebounce: () => vi.fn() }));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({
    mutate: mocks.mutate,
    tryMutate: (request: unknown) => mocks.tryMutate(request),
  }),
  useZeroQuery: (getQuery: () => unknown) => ({
    get current() {
      getQuery();
      return mocks.getInboxRows();
    },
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

const mountAttention = (lastRespondedAt?: number) =>
  $effect.root(() => {
    useConversationAttention({
      conversation: () => undefined,
      conversationId: () => CONVERSATION_ID,
      conversationReady: () => false,
      lastRespondedAt: () => lastRespondedAt,
    });
    flushSync();
  });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.beforeNavigate = undefined;
  mocks.getInboxRows = () => [];
  mocks.zeroAvailable = true;
  mocks.tryMutate.mockImplementation((request: unknown) =>
    mocks.zeroAvailable ? mocks.mutate(request) : undefined,
  );
});

test("marks the conversation as being read without pushing a delete", () => {
  const dispose = mountAttention();

  expect(mocks.setActiveReadKey).toHaveBeenCalledWith(ATTENTION_KEY);
  expect(mocks.mutate).not.toHaveBeenCalled();
  expect(mocks.notificationsListQuery).toHaveBeenCalledWith({ isRead: true, isArchived: false });

  dispose();
  expect(mocks.clearActiveReadKey).toHaveBeenCalledWith(ATTENTION_KEY);
});

test("pushes only the delete keys the inbox actually carries", () => {
  mocks.getInboxRows = () => [{ deleteKeys: [ATTENTION_KEY] }];

  const dispose = mountAttention();

  expect(mocks.mutate).toHaveBeenCalledTimes(1);
  expect(mocks.mutate).toHaveBeenCalledWith({ kind: "delete", deleteKey: ATTENTION_KEY });

  dispose();
});

test("pushes a delete for a key that lands while the conversation stays open", () => {
  const inbox = $state<{ rows: InboxRow[] }>({ rows: [] });
  mocks.getInboxRows = () => inbox.rows;

  const dispose = mountAttention();
  expect(mocks.mutate).not.toHaveBeenCalled();

  inbox.rows = [{ deleteKeys: [ATTENTION_KEY] }];
  flushSync();
  expect(mocks.mutate).toHaveBeenCalledTimes(1);

  inbox.rows = [{ deleteKeys: [ATTENTION_KEY] }, { deleteKeys: [SHARE_KEY] }];
  flushSync();
  expect(mocks.mutate).toHaveBeenCalledTimes(2);
  expect(mocks.mutate).toHaveBeenLastCalledWith({ kind: "delete", deleteKey: SHARE_KEY });

  inbox.rows = [{ deleteKeys: [ATTENTION_KEY, SHARE_KEY] }];
  flushSync();
  expect(mocks.mutate).toHaveBeenCalledTimes(2);

  dispose();
});

test("ignores delete keys belonging to another conversation", () => {
  mocks.getInboxRows = () => [{ deleteKeys: ["agentConversation::otherconversation"] }];

  const dispose = mountAttention();

  expect(mocks.mutate).not.toHaveBeenCalled();

  dispose();
});

test("drops a deferred read marker after Zero teardown", () => {
  const dispose = mountAttention(1);
  mocks.zeroAvailable = false;

  expect(mocks.beforeNavigate).toBeDefined();
  expect(() => mocks.beforeNavigate?.()).not.toThrow();
  expect(mocks.markConversationRead).toHaveBeenCalledWith(
    expect.objectContaining({ conversationId: CONVERSATION_ID }),
  );
  expect(mocks.tryMutate).toHaveBeenCalledOnce();
  expect(mocks.mutate).not.toHaveBeenCalled();

  dispose();
});
