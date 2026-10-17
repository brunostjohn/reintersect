/// <reference types="jest" />

import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { getPublicLinkPermalink } from "@reintersect/effect/schema/permalinkUrls";
import { queries } from "@reintersect/zero";
import { act, renderHook } from "@testing-library/react-native";
import { usePublicLink } from "./usePublicLink";

type QueryName = "org" | "circle" | "link" | "chatLink";

type Details = { type: "complete" } | { type: "unknown" } | { type: "error"; retry: () => void };

interface FakeMutation {
  readonly mutator: "create" | "rotate" | "stop";
  readonly args: Record<string, unknown>;
}

interface Deferred {
  readonly promise: Promise<{ type: string }>;
  readonly resolve: (result: { type: string }) => void;
}

const VIEWER = "member-1";

const TOKEN = "a".repeat(43);

const ROTATED_TOKEN = "b".repeat(43);

const ORIGIN = "https://shared.test";

const COMPLETE: Details = { type: "complete" };

const mockLive = {
  chatFlag: true as boolean | undefined,
  flag: { enabled: true, resolved: true },
  connection: { connected: false, complete: true },
  results: {} as Record<QueryName, readonly [unknown, Details]>,
};
const mockMutate = jest.fn();
const mockToast = jest.fn();

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: QueryName | false) =>
    query === false ? [undefined, { type: "unknown" }] : mockLive.results[query],
  useZero: () => ({ mutate: (mutation: FakeMutation) => mockMutate(mutation) }),
}));
jest.mock("@reintersect/zero", () => ({
  queries: {
    orgs: { current: () => "org" },
    circles: { byId: () => "circle" },
    publicLinks: { forSource: jest.fn(() => "link"), forChat: jest.fn(() => "chatLink") },
  },
  mutators: {
    publicLinks: {
      create: (args: unknown) => ({ mutator: "create", args }),
      rotate: (args: unknown) => ({ mutator: "rotate", args }),
      stop: (args: unknown) => ({ mutator: "stop", args }),
    },
  },
}));
jest.mock("@/lib/constants", () => ({
  ...jest.requireActual("@/lib/constants"),
  SHARE_URL: "https://shared.test",
}));
jest.mock("@/components/connect/useCircleConnection", () => ({
  useCircleConnection: (teamId: string | undefined) => ({
    identity: teamId !== undefined && mockLive.connection.connected ? { id: "peer-1" } : undefined,
    complete: teamId !== undefined && mockLive.connection.complete,
  }),
}));
jest.mock("@/hooks/publicLinks/usePublicLinksFlag", () => ({
  usePublicLinksFlag: () => mockLive.flag,
}));
jest.mock("@/hooks/useCircleChatFlag", () => ({
  useCircleChatFlag: () => mockLive.chatFlag,
}));
jest.mock("@/lib/member", () => ({ useMyMemberId: () => "member-1" }));
jest.mock("@/lib/toast", () => ({ showToast: (toast: unknown) => mockToast(toast) }));

const POST = {
  kind: "post",
  postId: "post-1",
  teamId: "team-1",
  replyCount: 5,
  unsupported: false,
} satisfies PublicLinkSource;

const DECISION = {
  kind: "decision",
  postId: "post-1",
  teamId: "team-1",
  currentDecisionId: "decision-1",
  unsupported: false,
} satisfies PublicLinkSource;

const CHAT_MESSAGE = {
  kind: "chatMessage",
  messageId: "message-1",
  teamId: "team-1",
  editedAt: null,
  unsupported: false,
} satisfies PublicLinkSource;

const CHAT_CONVERSATION = {
  kind: "chatConversation",
  postId: "post-1",
  teamId: "team-1",
  messageCount: 3,
  cardRevision: 1,
  phaseChangedAt: 0,
  currentDecisionId: null,
  unsupported: false,
} satisfies PublicLinkSource;

const chat = (ownerMemberId: string): PublicLinkSource => ({
  kind: "agentChat",
  conversationId: "conversation-1",
  ownerMemberId,
  eventCount: 4,
});

const passport = (memberId: string): PublicLinkSource => ({
  kind: "passport",
  memberId,
  nodeCount: 43,
});

const linkRow = (overrides: Record<string, unknown> = {}) => ({
  id: "link-1",
  kind: "post",
  token: TOKEN,
  title: "Launch plan",
  includeReplies: true,
  sourceCountAtSnapshot: 2,
  decisionId: null,
  createdById: VIEWER,
  createdBy: { user: { name: "Bruno St John" } },
  ...overrides,
});

const deferred = (): Deferred => {
  const holder: { resolve?: Deferred["resolve"] } = {};
  const promise = new Promise<{ type: string }>((resolve) => {
    holder.resolve = resolve;
  });

  return { promise, resolve: (result) => holder.resolve?.(result) };
};

const SUCCESS = { type: "success" };

const REJECTED = { type: "error", error: { message: "refused" } };

const urlFor = (token: string) => getPublicLinkPermalink({ origin: ORIGIN, kind: "post", token });

const lastMutation = (mutator: FakeMutation["mutator"]) =>
  mockMutate.mock.calls
    .map(([mutation]: [FakeMutation]) => mutation)
    .filter((mutation) => mutation.mutator === mutator)
    .at(-1);

const placeholderOf = (mutator: "create" | "rotate") => String(lastMutation(mutator)?.args.token);

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

const mount = (source: PublicLinkSource | undefined) => renderHook(() => usePublicLink(source));

const setLink = (current: unknown) => {
  mockLive.results.link = [current, COMPLETE];
};

const holdServer = () => {
  const server = deferred();

  mockMutate.mockImplementation(() => ({
    client: Promise.resolve(SUCCESS),
    server: server.promise,
  }));

  return server;
};

beforeEach(() => {
  mockLive.chatFlag = true;
  mockLive.flag = { enabled: true, resolved: true };
  mockLive.connection = { connected: false, complete: true };
  mockLive.results = {
    org: [{ publicLinksEnabled: true }, COMPLETE],
    circle: [{ external: false }, COMPLETE],
    link: [undefined, COMPLETE],
    chatLink: [undefined, COMPLETE],
  };
  mockMutate.mockReset();
  mockMutate.mockImplementation(() => ({
    client: Promise.resolve(SUCCESS),
    server: Promise.resolve(SUCCESS),
  }));
  mockToast.mockReset();
  jest.mocked(queries.publicLinks.forSource).mockClear();
  jest.mocked(queries.publicLinks.forChat).mockClear();
});

describe("usePublicLink readiness", () => {
  it("is not ready until the flag, the workspace, the circle and the link have loaded", () => {
    mockLive.flag = { enabled: true, resolved: false };
    mockLive.results.org = [undefined, { type: "unknown" }];
    mockLive.results.circle = [undefined, { type: "unknown" }];
    mockLive.connection.complete = false;
    mockLive.results.link = [undefined, { type: "unknown" }];

    const { result, rerender } = mount(POST);

    expect(result.current.ready).toBe(false);
    expect(result.current.shareable).toBe(false);

    mockLive.flag = { enabled: true, resolved: true };
    mockLive.results.org = [{ publicLinksEnabled: true }, COMPLETE];
    rerender(undefined);
    expect(result.current.ready).toBe(false);
    expect(result.current.shareable).toBe(false);

    mockLive.results.circle = [{ external: false }, COMPLETE];
    rerender(undefined);
    expect(result.current.ready).toBe(false);
    expect(result.current.shareable).toBe(false);

    mockLive.connection.complete = true;
    rerender(undefined);
    expect(result.current.ready).toBe(false);
    expect(result.current.shareable).toBe(true);

    mockLive.results.link = [undefined, COMPLETE];
    rerender(undefined);
    expect(result.current.ready).toBe(true);
    expect(result.current.shareable).toBe(true);
  });

  it("stays not ready without a source", () => {
    const { result } = mount(undefined);

    expect(result.current.ready).toBe(false);
    expect(result.current.shareable).toBe(false);
    expect(result.current.link).toBeUndefined();
    expect(queries.publicLinks.forSource).not.toHaveBeenCalled();
    expect(queries.publicLinks.forChat).not.toHaveBeenCalled();
  });

  it("reports a failed link load and retries that query", () => {
    const retryLink = jest.fn();

    mockLive.results.link = [undefined, { type: "error", retry: retryLink }];

    const { result } = mount(POST);

    expect(result.current.loadFailed).toBe(true);

    act(() => result.current.retry());
    expect(retryLink).toHaveBeenCalledTimes(1);
  });

  it("reports a failed gate load and retries the workspace and circle queries", () => {
    const retryOrg = jest.fn();
    const retryCircle = jest.fn();

    mockLive.results.org = [undefined, { type: "error", retry: retryOrg }];
    mockLive.results.circle = [undefined, { type: "error", retry: retryCircle }];

    const { result } = mount(POST);

    expect(result.current.loadFailed).toBe(true);

    act(() => result.current.retry());
    expect(retryOrg).toHaveBeenCalledTimes(1);
    expect(retryCircle).toHaveBeenCalledTimes(1);
  });
});

describe("usePublicLink gate", () => {
  it("hides sharing for conversations and decisions the server will not snapshot", () => {
    expect(mount({ ...POST, unsupported: true }).result.current.shareable).toBe(false);
    expect(mount({ ...DECISION, unsupported: true }).result.current.shareable).toBe(false);
    expect(mount(DECISION).result.current.shareable).toBe(true);
  });

  it("offers chat messages and conversations only in a chat circle with circle chat on", () => {
    expect(mount(CHAT_MESSAGE).result.current.shareable).toBe(false);

    mockLive.results.circle = [{ external: false, kind: "chat" }, COMPLETE];
    expect(mount(CHAT_MESSAGE).result.current.shareable).toBe(true);
    expect(mount(CHAT_CONVERSATION).result.current.shareable).toBe(true);

    mockLive.chatFlag = false;
    expect(mount(CHAT_MESSAGE).result.current.shareable).toBe(false);
  });

  it("waits for the circle chat flag before offering a chat message", () => {
    mockLive.results.circle = [{ external: false, kind: "chat" }, COMPLETE];
    mockLive.chatFlag = undefined;

    expect(mount(CHAT_MESSAGE).result.current.ready).toBe(false);
  });

  it("hides sharing in external or connected circles", () => {
    mockLive.results.circle = [{ external: true }, COMPLETE];
    expect(mount(POST).result.current.shareable).toBe(false);

    mockLive.results.circle = [{ external: false }, COMPLETE];
    mockLive.connection.connected = true;
    expect(mount(POST).result.current.shareable).toBe(false);
  });

  it("hides sharing while the flag is off but still exposes an existing link", () => {
    mockLive.flag = { enabled: false, resolved: true };

    const { result, rerender } = mount(POST);

    expect(result.current.shareable).toBe(false);
    expect(result.current.link).toBeUndefined();

    setLink(linkRow());
    rerender(undefined);
    expect(result.current.link).toMatchObject({ id: "link-1" });
    expect(result.current.url).toBe(urlFor(TOKEN));
    expect(result.current.shareable).toBe(false);
  });

  it("hides sharing while the workspace switch is off", () => {
    mockLive.results.org = [{ publicLinksEnabled: false }, COMPLETE];

    const { result } = mount(POST);

    expect(result.current.workspaceEnabled).toBe(false);
    expect(result.current.shareable).toBe(false);
    expect(result.current.ready).toBe(true);
  });

  it("lets only the owner share a chat, keyed by the conversation", () => {
    mockLive.results.circle = [undefined, { type: "unknown" }];
    mockLive.connection.complete = false;

    const owner = mount(chat(VIEWER)).result.current;

    expect(owner.ready).toBe(true);
    expect(owner.shareable).toBe(true);
    expect(queries.publicLinks.forChat).toHaveBeenCalledWith({ conversationId: "conversation-1" });
    expect(queries.publicLinks.forSource).not.toHaveBeenCalled();
    expect(mount(chat("member-2")).result.current.shareable).toBe(false);
  });

  it("reads a chat's link from its conversation once that query has it", () => {
    mockLive.results.chatLink = [{ id: "conversation-1" }, { type: "unknown" }];

    const { result, rerender } = mount(chat(VIEWER));

    expect(result.current.link).toBeUndefined();
    expect(result.current.ready).toBe(false);

    mockLive.results.chatLink = [
      { id: "conversation-1", publicLink: linkRow({ kind: "agentChat" }) },
      { type: "unknown" },
    ];
    rerender(undefined);
    expect(result.current.link).toMatchObject({ id: "link-1" });
    expect(result.current.ready).toBe(true);
    expect(result.current.url).toBe(
      getPublicLinkPermalink({ origin: ORIGIN, kind: "agentChat", token: TOKEN }),
    );
  });

  it("reports a failed chat link load and retries that query", () => {
    const retryChatLink = jest.fn();

    mockLive.results.chatLink = [undefined, { type: "error", retry: retryChatLink }];

    const { result } = mount(chat(VIEWER));

    expect(result.current.loadFailed).toBe(true);

    act(() => result.current.retry());
    expect(retryChatLink).toHaveBeenCalledTimes(1);
  });

  it("lets only the bearer share a passport, keyed by their member, and counts what is new", () => {
    mockLive.results.circle = [undefined, { type: "unknown" }];
    mockLive.connection.complete = false;
    setLink(linkRow({ kind: "passport", includeReplies: false, sourceCountAtSnapshot: 40 }));

    const bearer = mount(passport(VIEWER)).result.current;

    expect(bearer.ready).toBe(true);
    expect(bearer.shareable).toBe(true);
    expect(bearer.freshness).toEqual({ tag: "newThings", count: 3 });
    expect(queries.publicLinks.forSource).toHaveBeenCalledWith({
      kind: "passport",
      sourceId: VIEWER,
    });
    expect(mount(passport("member-2")).result.current.shareable).toBe(false);
  });
});

describe("usePublicLink create", () => {
  it("stays pending while the row still carries the placeholder token", async () => {
    const server = holdServer();
    const { result, rerender } = mount(POST);

    act(() => result.current.create(true));

    const placeholder = placeholderOf("create");

    expect(lastMutation("create")?.args).toEqual({
      id: expect.any(String),
      kind: "post",
      sourceId: "post-1",
      includeReplies: true,
      token: placeholder,
    });
    expect(result.current.pending).toBe("create");

    setLink(linkRow({ token: placeholder }));
    rerender(undefined);
    expect(result.current.pending).toBe("create");
    expect(result.current.url).toBeNull();

    server.resolve(SUCCESS);
    await flush();
    expect(result.current.pending).toBe("create");

    setLink(linkRow({ token: TOKEN }));
    rerender(undefined);
    expect(result.current.pending).toBeNull();
    expect(result.current.url).toBe(urlFor(TOKEN));
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("clears pending and says so when the server rejects the create", async () => {
    const server = holdServer();
    const { result, rerender } = mount(POST);

    act(() => result.current.create(false));
    expect(lastMutation("create")?.args).toMatchObject({ includeReplies: false });
    setLink(linkRow({ token: placeholderOf("create") }));
    rerender(undefined);
    expect(result.current.pending).toBe("create");

    setLink(undefined);
    server.resolve(REJECTED);
    await flush();
    expect(result.current.pending).toBeNull();
    expect(result.current.link).toBeUndefined();
    expect(result.current.url).toBeNull();
    expect(mockToast).toHaveBeenCalledWith({
      kind: "error",
      title: m.public_links_create_failed(),
    });
  });

  it("treats a placeholder row from before a remount as a pending create, with no URL", () => {
    setLink(linkRow({ token: createId() }));

    const { result, rerender } = mount(POST);

    expect(result.current.link).toMatchObject({ id: "link-1" });
    expect(result.current.pending).toBe("create");
    expect(result.current.url).toBeNull();

    act(() => result.current.update());
    expect(mockMutate).not.toHaveBeenCalled();

    setLink(linkRow({ token: TOKEN }));
    rerender(undefined);
    expect(result.current.pending).toBeNull();
    expect(result.current.url).toBe(urlFor(TOKEN));
  });
});

describe("usePublicLink update", () => {
  it("keeps the previous URL while the new snapshot is made", async () => {
    setLink(linkRow());

    const server = holdServer();
    const { result, rerender } = mount(POST);

    act(() => result.current.update());

    const placeholder = placeholderOf("rotate");

    expect(lastMutation("rotate")?.args).toEqual({
      id: "link-1",
      includeReplies: true,
      token: placeholder,
    });
    expect(result.current.pending).toBe("update");

    setLink(linkRow({ token: placeholder }));
    rerender(undefined);
    expect(result.current.pending).toBe("update");
    expect(result.current.url).toBe(urlFor(TOKEN));

    setLink(linkRow({ token: ROTATED_TOKEN }));
    server.resolve(SUCCESS);
    await flush();
    expect(result.current.pending).toBeNull();
    expect(result.current.url).toBe(urlFor(ROTATED_TOKEN));
  });

  it("rotates with the new choice when replies are flipped, and ignores a no-op flip", async () => {
    setLink(linkRow());

    const { result } = mount(POST);

    act(() => result.current.setIncludeReplies(true));
    expect(mockMutate).not.toHaveBeenCalled();

    act(() => result.current.setIncludeReplies(false));
    expect(lastMutation("rotate")?.args).toEqual({
      id: "link-1",
      includeReplies: false,
      token: expect.any(String),
    });

    await flush();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("returns to the old link and says so when the server rejects the update", async () => {
    setLink(linkRow());

    const server = holdServer();
    const { result, rerender } = mount(POST);

    act(() => result.current.update());
    setLink(linkRow({ token: placeholderOf("rotate") }));
    rerender(undefined);

    setLink(linkRow());
    server.resolve(REJECTED);
    await flush();
    expect(result.current.pending).toBeNull();
    expect(result.current.url).toBe(urlFor(TOKEN));
    expect(mockToast).toHaveBeenCalledWith({
      kind: "error",
      title: m.public_links_update_failed(),
    });
  });
});

describe("usePublicLink stop and details", () => {
  it("stops optimistically with no pending state, and says so when it fails", async () => {
    setLink(linkRow());
    holdServer().resolve(REJECTED);

    const { result } = mount(POST);

    act(() => result.current.stop());
    expect(lastMutation("stop")?.args).toEqual({ id: "link-1" });
    expect(result.current.pending).toBeNull();

    await flush();
    expect(mockToast).toHaveBeenCalledWith({
      kind: "error",
      title: m.public_links_stop_failed(),
    });
  });

  it("names the sharer only when it is someone else, and reports new replies", () => {
    setLink(linkRow());

    const own = mount(POST).result.current;

    expect(own.sharerName).toBeNull();
    expect(own.freshness).toEqual({ tag: "newReplies", count: 3 });

    setLink(linkRow({ createdById: "member-2", createdBy: { user: { name: "Ana Kim" } } }));
    expect(mount(POST).result.current.sharerName).toBe("Ana Kim");
  });
});
