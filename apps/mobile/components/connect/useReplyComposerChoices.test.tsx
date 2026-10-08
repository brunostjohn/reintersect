/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ReactNode } from "react";
import type { CircleConnection } from "./useCircleConnection";
import { act, renderHook } from "@testing-library/react-native";
import { CircleConnectionContext } from "./circleConnectionContext";
import { useReplyComposerChoices } from "./useReplyComposerChoices";

interface ThreadRow {
  id: string;
  internal: boolean;
  author: { kind: string };
  replies: ReadonlyArray<{ author: { kind: string } }>;
}

const mockThreads = new Map<string, ThreadRow>();
const mockLoad: { type: "complete" | "unknown" } = { type: "complete" };

jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: { id: string } | false) =>
    query === false
      ? [undefined, { type: "unknown" }]
      : [mockThreads.get(query.id), { type: mockLoad.type }],
}));
jest.mock("@reintersect/zero", () => ({
  queries: { replies: { replyById: (args: { id: string }) => args } },
}));

const COUNTERPART = {
  avatarUrl: null,
  displayName: "Review v9 Guild",
  id: "peer-guild",
  kind: "discord" as const,
  organizationId: null,
  role: "peer" as const,
  status: "active",
};

const connection = (live: boolean) =>
  ({
    complete: true,
    identity: { counterpart: live ? COUNTERPART : undefined, live, readOnly: false },
    notFound: false,
    peer: undefined,
    readOnly: false,
    writable: true,
  }) as unknown as CircleConnection;

const ROOT = { author: { kind: "member" } };

interface HookProps {
  targetId: string | null;
  mentionsAgent: boolean;
}

const renderChoices = (
  live = true,
  initial: HookProps = { targetId: null, mentionsAgent: false },
) =>
  renderHook(
    ({ targetId, mentionsAgent }: HookProps) =>
      useReplyComposerChoices({ external: true, mentionsAgent, root: ROOT, targetId }),
    {
      initialProps: initial,
      wrapper: ({ children }: { children: ReactNode }) => (
        <CircleConnectionContext.Provider value={connection(live)}>
          {children}
        </CircleConnectionContext.Provider>
      ),
    },
  );

beforeEach(() => {
  mockThreads.clear();
  mockLoad.type = "complete";
  mockThreads.set("thread-agent", {
    author: { kind: "member" },
    id: "thread-agent",
    internal: false,
    replies: [{ author: { kind: "agent" } }],
  });
  mockThreads.set("thread-note", {
    author: { kind: "member" },
    id: "thread-note",
    internal: true,
    replies: [],
  });
  mockThreads.set("thread-bot", {
    author: { kind: "agent" },
    id: "thread-bot",
    internal: false,
    replies: [],
  });
});

it("shares a reply in a live connected circle and offers the partner toggle", () => {
  const { result } = renderChoices();

  expect(result.current.canMarkInternal).toBe(true);
  expect(result.current.counterpart?.displayName).toBe("Review v9 Guild");
  expect(result.current.sendsInternal).toBe(false);
  expect(result.current.internalDefault).toBe(false);
});

it("starts internal in a thread the agent answered and reports the default", () => {
  const { result } = renderChoices(true, { targetId: "thread-agent", mentionsAgent: false });

  expect(result.current.internal).toBe(true);
  expect(result.current.sendsInternal).toBe(true);
  expect(result.current.internalDefault).toBe(true);

  act(() => result.current.setInternal(false));

  expect(result.current.sendsInternal).toBe(false);
  expect(result.current.internalDefault).toBe(true);
});

it("locks an internal note thread internal and an agent thread as unshared", () => {
  const { result, rerender } = renderChoices(true, {
    targetId: "thread-note",
    mentionsAgent: false,
  });

  expect(result.current.internalLock).toBe("internal");
  expect(result.current.sendsInternal).toBe(true);

  rerender({ targetId: "thread-bot", mentionsAgent: false });

  expect(result.current.internalLock).toBe("agent");
  expect(result.current.sendsInternal).toBe(false);
  expect(result.current.internalDefault).toBe(false);
});

it("forces a reply that mentions Reintersect internal", () => {
  const { result } = renderChoices(true, { targetId: null, mentionsAgent: true });

  expect(result.current.internalLock).toBe("mention");
  expect(result.current.sendsInternal).toBe(true);
  expect(result.current.internalBehindMention).toBe(false);
});

it("holds the send while the target thread loads", () => {
  mockLoad.type = "unknown";
  mockThreads.clear();

  expect(
    renderChoices(true, { targetId: "thread-agent", mentionsAgent: false }).result.current.pending,
  ).toBe(true);
});

it("keeps everything local in a circle that is not connected", () => {
  const { result } = renderChoices(false, { targetId: "thread-agent", mentionsAgent: true });

  expect(result.current.canMarkInternal).toBe(false);
  expect(result.current.counterpart).toBeUndefined();
  expect(result.current.sendsInternal).toBe(false);
  expect(result.current.pending).toBe(false);
});
