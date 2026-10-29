import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { getPublicLinkPermalink } from "@reintersect/effect/schema/permalinkUrls";
import { queries } from "@reintersect/zero";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { SHARE_URL } from "$lib/constants";
import { usePublicLink } from "./usePublicLink.svelte";

type MutatorName = "create" | "rotate" | "stop";

interface FakeQuery {
  readonly name: string;
}

interface FakeResult {
  readonly current?: unknown;
  readonly complete: boolean;
  readonly error?: unknown;
}

interface FakeMutationDefinition {
  readonly mutator: MutatorName;
  readonly settlement?: string;
  readonly errorMessage?: string;
}

const VIEWER = "member-1";

const TOKEN = "a".repeat(43);

const ROTATED_TOKEN = "b".repeat(43);

const live = $state({
  flag: { value: true, resolved: true },
  chatFlag: { value: true as boolean | undefined, resolved: true },
  connection: { connected: false, complete: true },
  pending: { create: false, rotate: false, stop: false },
  results: {} as Record<string, FakeResult>,
});

const refetch = vi.fn();

const mutations = {
  mutate: { create: vi.fn(), rotate: vi.fn(), stop: vi.fn() },
  definitions: {} as Partial<Record<MutatorName, FakeMutationDefinition>>,
};

const resultOf = (query: FakeQuery | undefined) =>
  query === undefined ? undefined : live.results[query.name];

vi.mock("@reintersect/zero", () => ({
  queries: {
    orgs: { current: () => ({ name: "org" }) },
    circles: { byId: vi.fn(() => ({ name: "circle" })) },
    publicLinks: {
      forSource: vi.fn(() => ({ name: "link" })),
      forChat: vi.fn(() => ({ name: "chatLink" })),
      circleRole: vi.fn(() => ({ name: "role" })),
    },
  },
  mutators: { publicLinks: { create: "create", rotate: "rotate", stop: "stop" } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => FakeQuery | undefined) => ({
    get current() {
      return resultOf(query())?.current;
    },
    get complete() {
      return resultOf(query())?.complete ?? false;
    },
    get error() {
      return resultOf(query())?.error;
    },
    refetch: () => refetch(query()?.name),
  }),
  useZeroMutation: (definition: () => FakeMutationDefinition) => {
    const { mutator } = definition();

    mutations.definitions[mutator] = definition();

    return {
      get isPending() {
        return live.pending[mutator];
      },
      mutate: mutations.mutate[mutator],
    };
  },
}));

vi.mock("$lib/components/connect/circleConnection.svelte", () => ({
  useCircleConnection: (teamId: () => string | undefined) => ({
    get identity() {
      return teamId() !== undefined && live.connection.connected ? { id: "peer-1" } : undefined;
    },
    get complete() {
      return teamId() !== undefined && live.connection.complete;
    },
  }),
}));

vi.mock("./usePublicLinksFlag.svelte", () => ({
  usePublicLinksFlag: () => ({
    get flagValue() {
      return live.flag.value;
    },
    get flagResolved() {
      return live.flag.resolved;
    },
  }),
}));

vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => ({
    get flagValue() {
      return live.chatFlag.value;
    },
    get resolved() {
      return live.chatFlag.resolved;
    },
  }),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: VIEWER }),
}));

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

const chat = (ownerMemberId: string): PublicLinkSource => ({
  kind: "agentChat",
  conversationId: "conversation-1",
  ownerMemberId,
  eventCount: 4,
});

const passport = (memberId: string): PublicLinkSource => ({
  kind: "passport",
  memberId,
  nodeCount: 40,
});

const MESSAGE = {
  kind: "chatMessage",
  messageId: "message-1",
  teamId: "team-1",
  editedAt: null,
  unsupported: false,
} satisfies PublicLinkSource;

const CONVERSATION = {
  kind: "chatConversation",
  postId: "post-1",
  teamId: "team-1",
  messageCount: 12,
  cardRevision: 4,
  phaseChangedAt: 1000,
  currentDecisionId: null,
  unsupported: false,
} satisfies PublicLinkSource;

const story = (overrides: Partial<Extract<PublicLinkSource, { kind: "story" }>> = {}) =>
  ({
    kind: "story",
    storyId: "story-1",
    teamId: null,
    audience: "workspace",
    ownerMemberId: null,
    closed: false,
    docRevision: 14,
    ...overrides,
  }) satisfies PublicLinkSource;

const CIRCLE_STORY = story({ audience: "circle", teamId: "team-1" });

const CHAT_CIRCLE = { current: { external: false, kind: "chat" }, complete: true };

const linkRow = (overrides: Record<string, unknown> = {}) => ({
  id: "link-1",
  kind: "post",
  token: TOKEN,
  title: "Launch plan",
  includeReplies: true,
  sourceCountAtSnapshot: 2,
  decisionId: null,
  shape: "whole",
  snapshotAt: 2000,
  createdById: VIEWER,
  createdBy: { user: { name: "Bruno St John" } },
  ...overrides,
});

const setLink = (current: unknown) => {
  live.results.link = { current, complete: true };
};

const urlFor = (token: string) =>
  getPublicLinkPermalink({ origin: SHARE_URL, kind: "post", token });

const placeholderOf = (mutator: "create" | "rotate") => {
  const [args] = mutations.mutate[mutator].mock.lastCall ?? [];

  return (args as { token: string }).token;
};

const mount = (source: PublicLinkSource | undefined) => {
  const holder: { store?: ReturnType<typeof usePublicLink> } = {};
  const cleanup = $effect.root(() => {
    holder.store = usePublicLink(() => source);
  });

  onTestFinished(cleanup);
  flushSync();

  const { store } = holder;
  if (!store) throw new Error("Expected a public link store");

  return store;
};

beforeEach(() => {
  live.flag = { value: true, resolved: true };
  live.chatFlag = { value: true, resolved: true };
  live.connection = { connected: false, complete: true };
  live.pending = { create: false, rotate: false, stop: false };
  live.results = {
    org: { current: { publicLinksEnabled: true }, complete: true },
    circle: { current: { external: false }, complete: true },
    link: { current: undefined, complete: true },
    chatLink: { current: undefined, complete: true },
    role: { current: { role: "member" }, complete: true },
  };

  for (const mutate of Object.values(mutations.mutate)) mutate.mockClear();
  refetch.mockClear();
  vi.mocked(queries.publicLinks.forSource).mockClear();
  vi.mocked(queries.publicLinks.forChat).mockClear();
  vi.mocked(queries.circles.byId).mockClear();
});

describe("usePublicLink readiness", () => {
  it("is not ready until the flag, the workspace, the circle and the link have loaded", () => {
    live.flag.resolved = false;
    live.results.org = { complete: false };
    live.results.circle = { complete: false };
    live.connection.complete = false;
    live.results.link = { complete: false };

    const store = mount(POST);

    expect(store.ready).toBe(false);
    expect(store.shareable).toBe(false);

    live.flag.resolved = true;
    live.results.org = { current: { publicLinksEnabled: true }, complete: true };
    expect(store.ready).toBe(false);
    expect(store.shareable).toBe(false);

    live.results.circle = { current: { external: false }, complete: true };
    expect(store.ready).toBe(false);
    expect(store.shareable).toBe(false);

    live.connection.complete = true;
    expect(store.ready).toBe(false);

    live.results.link = { complete: true };
    expect(store.ready).toBe(true);
    expect(store.shareable).toBe(true);
  });

  it("offers sharing as soon as the gate has loaded, without waiting for the link", () => {
    live.results.link = { complete: false };

    const store = mount(POST);

    expect(store.shareable).toBe(true);
    expect(store.ready).toBe(false);
  });

  it("stays not ready without a source", () => {
    const store = mount(undefined);

    expect(store.ready).toBe(false);
    expect(store.shareable).toBe(false);
    expect(store.link).toBeUndefined();
  });

  it("reports a failed link load", () => {
    live.results.link = { complete: false, error: { message: "boom" } };

    expect(mount(POST).loadFailed).toBe(true);
  });

  it("reports a failed gate load and retries only the queries that failed", () => {
    live.results.link = { complete: false, error: { message: "boom" } };
    live.results.circle = { complete: false, error: { message: "boom" } };

    const store = mount(POST);

    expect(store.loadFailed).toBe(true);

    store.retry();

    expect(refetch.mock.calls).toEqual([["link"], ["circle"]]);
  });
});

describe("usePublicLink gate", () => {
  it("hides sharing for conversations and decisions the server will not snapshot", () => {
    expect(mount({ ...POST, unsupported: true }).shareable).toBe(false);
    expect(mount({ ...DECISION, unsupported: true }).shareable).toBe(false);
    expect(mount(DECISION).shareable).toBe(true);
  });

  it("hides sharing in external or connected circles", () => {
    live.results.circle = { current: { external: true }, complete: true };
    expect(mount(POST).shareable).toBe(false);

    live.results.circle = { current: { external: false }, complete: true };
    live.connection.connected = true;
    expect(mount(POST).shareable).toBe(false);
  });

  it("hides sharing while the flag or the workspace switch is off", () => {
    live.flag.value = false;

    const flagOff = mount(POST);

    expect(flagOff.visible).toBe(false);
    expect(flagOff.shareable).toBe(false);
    expect(flagOff.link).toBeUndefined();

    setLink(linkRow());
    expect(flagOff.link).toMatchObject({ id: "link-1" });
    expect(flagOff.url).toBe(urlFor(TOKEN));
    expect(flagOff.shareable).toBe(false);

    live.flag.value = true;
    live.results.org = { current: { publicLinksEnabled: false }, complete: true };

    const workspaceOff = mount(POST);

    expect(workspaceOff.workspaceEnabled).toBe(false);
    expect(workspaceOff.shareable).toBe(false);
  });

  it("lets only the owner share a chat, keyed by the conversation", () => {
    live.results.circle = { complete: false };
    live.connection.complete = false;

    const owner = mount(chat(VIEWER));

    expect(owner.ready).toBe(true);
    expect(owner.shareable).toBe(true);
    expect(queries.publicLinks.forChat).toHaveBeenCalledWith({ conversationId: "conversation-1" });
    expect(queries.publicLinks.forSource).not.toHaveBeenCalled();
    expect(mount(chat("member-2")).shareable).toBe(false);
  });

  it("reads a chat's link from its conversation once that query has it", () => {
    live.results.chatLink = { current: { id: "conversation-1" }, complete: false };

    const store = mount(chat(VIEWER));

    expect(store.link).toBeUndefined();
    expect(store.ready).toBe(false);

    live.results.chatLink = {
      current: { id: "conversation-1", publicLink: linkRow({ kind: "agentChat" }) },
      complete: false,
    };
    expect(store.link).toMatchObject({ id: "link-1" });
    expect(store.ready).toBe(true);
    expect(store.url).toBe(
      getPublicLinkPermalink({ origin: SHARE_URL, kind: "agentChat", token: TOKEN }),
    );
  });

  it("reports a failed chat link load and retries that query", () => {
    live.results.chatLink = { complete: false, error: { message: "boom" } };

    const store = mount(chat(VIEWER));

    expect(store.loadFailed).toBe(true);

    store.retry();

    expect(refetch.mock.calls).toEqual([["chatLink"]]);
  });
});

describe("usePublicLink create", () => {
  it("stays pending while the row still carries the placeholder token", () => {
    const store = mount(POST);

    live.pending.create = true;
    store.create(true);

    const placeholder = placeholderOf("create");

    expect(mutations.mutate.create).toHaveBeenCalledWith({
      id: expect.any(String),
      kind: "post",
      sourceId: "post-1",
      includeReplies: true,
      token: placeholder,
    });
    expect(store.pending).toBe("create");

    setLink(linkRow({ token: placeholder }));
    live.pending.create = false;
    expect(store.pending).toBe("create");
    expect(store.url).toBeNull();
    expect(store.embedCode).toBeNull();

    setLink(linkRow({ token: TOKEN }));
    expect(store.pending).toBeNull();
    expect(store.url).toBe(urlFor(TOKEN));
    expect(store.embedCode).toContain(`/embed/post/${TOKEN}`);
    expect(store.embedCode).toContain(m.public_links_embed_frame_title({ title: "Launch plan" }));
  });

  it("clears pending when the server rejects the create and the row rolls back", () => {
    const store = mount(POST);

    live.pending.create = true;
    store.create(false);
    setLink(linkRow({ token: placeholderOf("create") }));
    expect(store.pending).toBe("create");

    setLink(undefined);
    live.pending.create = false;
    expect(store.pending).toBeNull();
    expect(store.link).toBeUndefined();
    expect(store.url).toBeNull();
    expect(mutations.definitions.create).toMatchObject({
      settlement: "authoritative",
      errorMessage: m.public_links_create_failed(),
    });
  });

  it("treats a placeholder row from before a remount as a pending create, with no URL", () => {
    setLink(linkRow({ token: createId(), createdAt: 1000, snapshotAt: 5000 }));

    const store = mount(POST);

    expect(store.link).toMatchObject({ id: "link-1" });
    expect(store.pending).toBe("create");
    expect(store.url).toBeNull();
    expect(store.embedCode).toBeNull();

    store.update(true);
    expect(mutations.mutate.rotate).not.toHaveBeenCalled();

    setLink(linkRow({ token: TOKEN }));
    expect(store.pending).toBeNull();
    expect(store.url).toBe(urlFor(TOKEN));
  });
});

describe("usePublicLink update", () => {
  it("keeps the previous URL while the new snapshot is made", () => {
    setLink(linkRow());

    const store = mount(POST);

    live.pending.rotate = true;
    store.update(false);

    const placeholder = placeholderOf("rotate");

    expect(mutations.mutate.rotate).toHaveBeenCalledWith({
      id: "link-1",
      includeReplies: false,
      token: placeholder,
    });

    setLink(linkRow({ token: placeholder, includeReplies: false }));
    live.pending.rotate = false;
    expect(store.pending).toBe("update");
    expect(store.url).toBe(urlFor(TOKEN));

    setLink(linkRow({ token: ROTATED_TOKEN, includeReplies: false }));
    expect(store.pending).toBeNull();
    expect(store.url).toBe(urlFor(ROTATED_TOKEN));
  });

  it("returns to the old link when the server rejects the update", () => {
    setLink(linkRow());

    const store = mount(POST);

    live.pending.rotate = true;
    store.update(true);
    setLink(linkRow({ token: placeholderOf("rotate") }));

    setLink(linkRow());
    live.pending.rotate = false;
    expect(store.pending).toBeNull();
    expect(store.url).toBe(urlFor(TOKEN));
    expect(mutations.definitions.rotate).toMatchObject({
      settlement: "authoritative",
      errorMessage: m.public_links_update_failed(),
    });
  });
});

describe("usePublicLink stop and details", () => {
  it("stops optimistically with no pending state", () => {
    setLink(linkRow());

    const store = mount(POST);

    store.stop();

    expect(mutations.mutate.stop).toHaveBeenCalledWith({ id: "link-1" });
    expect(store.pending).toBeNull();
    expect(mutations.definitions.stop?.settlement).toBeUndefined();
    expect(mutations.definitions.stop?.errorMessage).toBe(m.public_links_stop_failed());
  });

  it("names the sharer only when it is someone else, and reports new replies", () => {
    setLink(linkRow());

    const own = mount(POST);

    expect(own.sharerName).toBeNull();
    expect(own.freshness).toEqual({ tag: "newReplies", count: 3 });

    setLink(linkRow({ createdById: "member-2", createdBy: { user: { name: "Ana Kim" } } }));
    expect(mount(POST).sharerName).toBe("Ana Kim");
  });
});

describe("usePublicLink passport", () => {
  it("lets only the bearer share a passport, keyed by the member, without a circle", () => {
    live.results.circle = { complete: false };
    live.connection.complete = false;

    const own = mount(passport(VIEWER));

    expect(own.ready).toBe(true);
    expect(own.shareable).toBe(true);
    expect(queries.publicLinks.forSource).toHaveBeenCalledWith({
      kind: "passport",
      sourceId: VIEWER,
    });
    expect(mount(passport("member-2")).shareable).toBe(false);
  });

  it("creates and updates with the Show people choice, never with replies", () => {
    const store = mount(passport(VIEWER));

    store.create(true);

    expect(mutations.mutate.create).toHaveBeenCalledWith({
      id: expect.any(String),
      kind: "passport",
      sourceId: VIEWER,
      includeReplies: false,
      includePeople: true,
      token: expect.any(String),
    });

    setLink(linkRow({ kind: "passport", includeReplies: false, includePeople: true }));
    store.update(false);

    expect(mutations.mutate.rotate).toHaveBeenCalledWith({
      id: "link-1",
      includeReplies: false,
      includePeople: false,
      token: expect.any(String),
    });
  });

  it("counts what was added to the map since the snapshot", () => {
    setLink(linkRow({ kind: "passport", includeReplies: false, sourceCountAtSnapshot: 34 }));

    expect(mount(passport(VIEWER)).freshness).toEqual({ tag: "newThings", count: 6 });
  });
});

describe("usePublicLink chat messages and conversations", () => {
  it("waits for the circle chat flag before it offers a chat share", () => {
    live.results.circle = CHAT_CIRCLE;
    live.chatFlag = { value: undefined, resolved: false };

    const store = mount(MESSAGE);

    expect(store.ready).toBe(false);
    expect(store.shareable).toBe(false);

    live.chatFlag = { value: true, resolved: true };
    expect(store.ready).toBe(true);
    expect(store.shareable).toBe(true);
    expect(queries.publicLinks.forSource).toHaveBeenCalledWith({
      kind: "chatMessage",
      sourceId: "message-1",
    });
  });

  it("never holds a post back for the circle chat flag", () => {
    live.chatFlag = { value: undefined, resolved: false };

    const store = mount(POST);

    expect(store.ready).toBe(true);
    expect(store.shareable).toBe(true);
  });

  it("offers chat shares only in a chat circle of the workspace with circle chat on", () => {
    live.results.circle = CHAT_CIRCLE;
    expect(mount(MESSAGE).shareable).toBe(true);
    expect(mount(CONVERSATION).shareable).toBe(true);
    expect(mount({ ...MESSAGE, unsupported: true }).shareable).toBe(false);
    expect(mount({ ...CONVERSATION, unsupported: true }).shareable).toBe(false);

    live.chatFlag = { value: false, resolved: true };
    expect(mount(MESSAGE).shareable).toBe(false);
    expect(mount(CONVERSATION).shareable).toBe(false);

    live.chatFlag = { value: true, resolved: true };
    live.results.circle = { current: { external: false, kind: "posts" }, complete: true };
    expect(mount(CONVERSATION).shareable).toBe(false);

    live.results.circle = { current: { external: true, kind: "chat" }, complete: true };
    expect(mount(MESSAGE).shareable).toBe(false);

    live.results.circle = CHAT_CIRCLE;
    live.connection.connected = true;
    expect(mount(MESSAGE).shareable).toBe(false);
  });

  it("creates a message link with no choices and a conversation link with its shape", () => {
    live.results.circle = CHAT_CIRCLE;

    mount(MESSAGE).create(true);

    expect(mutations.mutate.create).toHaveBeenLastCalledWith({
      id: expect.any(String),
      kind: "chatMessage",
      sourceId: "message-1",
      includeReplies: false,
      token: expect.any(String),
    });

    const conversation = mount(CONVERSATION);

    conversation.create(false, "outcome");

    expect(mutations.mutate.create).toHaveBeenLastCalledWith({
      id: expect.any(String),
      kind: "chatConversation",
      sourceId: "post-1",
      includeReplies: false,
      shape: "outcome",
      token: expect.any(String),
    });
    expect(conversation.ready).toBe(true);
    expect(queries.publicLinks.forSource).toHaveBeenLastCalledWith({
      kind: "chatConversation",
      sourceId: "post-1",
    });
  });

  it("updates a conversation link to the other shape and builds its share URL", () => {
    live.results.circle = CHAT_CIRCLE;
    setLink(linkRow({ kind: "chatConversation", includeReplies: false, title: "Pricing page" }));

    const store = mount(CONVERSATION);

    store.update(false, "outcome");

    expect(mutations.mutate.rotate).toHaveBeenCalledWith({
      id: "link-1",
      includeReplies: false,
      shape: "outcome",
      token: expect.any(String),
    });
    expect(store.url).toBe(
      getPublicLinkPermalink({ origin: SHARE_URL, kind: "chatConversation", token: TOKEN }),
    );
    expect(store.embedCode).toContain(`/embed/conversation/${TOKEN}`);
  });

  it("says what changed since the snapshot for each chat shape", () => {
    live.results.circle = CHAT_CIRCLE;
    setLink(linkRow({ kind: "chatMessage", includeReplies: false, snapshotAt: 2000 }));

    expect(mount(MESSAGE).freshness).toEqual({ tag: "asOf" });
    expect(mount({ ...MESSAGE, editedAt: 3000 }).freshness).toEqual({ tag: "edited" });

    setLink(linkRow({ kind: "chatConversation", includeReplies: false, sourceCountAtSnapshot: 9 }));
    expect(mount(CONVERSATION).freshness).toEqual({ tag: "newMessages", count: 3 });

    setLink(
      linkRow({
        kind: "chatConversation",
        includeReplies: false,
        shape: "outcome",
        sourceCountAtSnapshot: 4,
      }),
    );
    expect(mount(CONVERSATION).freshness).toEqual({ tag: "asOf" });
    expect(mount({ ...CONVERSATION, cardRevision: 5 }).freshness).toEqual({ tag: "movedOn" });
    expect(mount({ ...CONVERSATION, phaseChangedAt: 2500 }).freshness).toEqual({ tag: "movedOn" });
    expect(mount({ ...CONVERSATION, currentDecisionId: "decision-1" }).freshness).toEqual({
      tag: "movedOn",
    });
  });
});

describe("usePublicLink gate readiness", () => {
  it("reports the gate ready once it has loaded, without waiting for the link", () => {
    live.results.org = { complete: false };
    live.results.link = { complete: false };

    const store = mount(story());

    expect(store.gateReady).toBe(false);

    live.results.org = { current: { publicLinksEnabled: true }, complete: true };
    expect(store.gateReady).toBe(true);
    expect(store.ready).toBe(false);
  });

  it("reports whether the flag has resolved", () => {
    live.flag = { value: false, resolved: true };
    expect(mount(story()).flagResolved).toBe(true);

    live.flag = { value: true, resolved: false };
    expect(mount(story())).toMatchObject({ flagResolved: false, gateReady: false });
  });
});

describe("usePublicLink stories", () => {
  it("shares a workspace story without a circle, keyed by the story", () => {
    live.results.circle = { complete: false };
    live.connection.complete = false;

    const store = mount(story());

    expect(store.ready).toBe(true);
    expect(store.shareable).toBe(true);
    expect(store.refusal).toBeNull();
    expect(queries.publicLinks.forSource).toHaveBeenCalledWith({
      kind: "story",
      sourceId: "story-1",
    });
    expect(queries.circles.byId).not.toHaveBeenCalled();
  });

  it("waits for a circle story's circle and refuses one shared with another workspace", () => {
    live.results.circle = { complete: false };

    const pending = mount(CIRCLE_STORY);

    expect(pending.ready).toBe(false);
    expect(pending.shareable).toBe(false);
    expect(pending.refusal).toBeNull();

    live.results.circle = { current: { external: false }, complete: true };
    expect(pending.shareable).toBe(true);
    expect(queries.circles.byId).toHaveBeenCalledWith({ circleId: "team-1" });

    live.results.circle = { current: { external: true }, complete: true };
    expect(mount(CIRCLE_STORY)).toMatchObject({ shareable: false, refusal: "external_circle" });

    live.results.circle = { current: { external: false }, complete: true };
    live.connection.connected = true;
    expect(mount(CIRCLE_STORY)).toMatchObject({ shareable: false, refusal: "external_circle" });
  });

  it("says why a closed, pair or someone else's agent chat story can't be shared", () => {
    expect(mount(story({ closed: true }))).toMatchObject({
      shareable: false,
      refusal: "story_closed",
    });
    expect(mount(story({ audience: "pair" }))).toMatchObject({
      shareable: false,
      refusal: "pair_story",
    });
    expect(mount(story({ audience: "agentChat", ownerMemberId: "member-2" }))).toMatchObject({
      shareable: false,
      refusal: "not_owner",
    });
    expect(mount(story({ audience: "agentChat", ownerMemberId: VIEWER }))).toMatchObject({
      shareable: true,
      refusal: null,
    });
    expect(mount(story({ audience: "member", ownerMemberId: VIEWER })).shareable).toBe(true);
  });

  it("keeps the story's own reason apart from the flag and the workspace switch", () => {
    live.flag.value = false;
    expect(mount(story({ audience: "pair" }))).toMatchObject({
      shareable: false,
      refusal: "pair_story",
    });

    live.flag.value = true;
    live.results.org = { current: { publicLinksEnabled: false }, complete: true };
    expect(mount(story())).toMatchObject({ shareable: false, refusal: null });
  });

  it("gives no story reason for other kinds or before the gate has loaded", () => {
    expect(mount(chat("member-2"))).toMatchObject({ shareable: false, refusal: null });

    live.results.org = { complete: false };
    expect(mount(story({ audience: "pair" }))).toMatchObject({ ready: false, refusal: null });
  });

  it("creates and updates a story link with no choices", () => {
    mount(story()).create(true);

    expect(mutations.mutate.create).toHaveBeenLastCalledWith({
      id: expect.any(String),
      kind: "story",
      sourceId: "story-1",
      includeReplies: false,
      token: expect.any(String),
    });

    setLink(linkRow({ kind: "story", includeReplies: false, sourceCountAtSnapshot: 14 }));

    const store = mount(story());

    store.update(true);

    expect(mutations.mutate.rotate).toHaveBeenLastCalledWith({
      id: "link-1",
      includeReplies: false,
      token: expect.any(String),
    });
    expect(store.url).toBe(
      getPublicLinkPermalink({ origin: SHARE_URL, kind: "story", token: TOKEN }),
    );
    expect(store.embedCode).toContain(`/embed/story/${TOKEN}`);
  });

  it("says the story moved on once its document passed the snapshot", () => {
    setLink(linkRow({ kind: "story", includeReplies: false, sourceCountAtSnapshot: 14 }));

    expect(mount(story()).freshness).toEqual({ tag: "asOf" });
    expect(mount(story({ docRevision: 15 })).freshness).toEqual({ tag: "movedOn" });
  });
});

describe("usePublicLink widening a conversation link", () => {
  it("lets the sharer and circle admins widen, and nobody else", () => {
    live.results.circle = CHAT_CIRCLE;
    setLink(linkRow({ kind: "chatConversation", includeReplies: false, shape: "outcome" }));

    expect(mount(CONVERSATION).canWiden).toBe(true);

    setLink(
      linkRow({
        kind: "chatConversation",
        includeReplies: false,
        createdById: "member-2",
        createdBy: { user: { name: "Ana Kim" } },
      }),
    );
    expect(mount(CONVERSATION).canWiden).toBe(false);

    live.results.role = { current: { role: "admin" }, complete: true };
    expect(mount(CONVERSATION).canWiden).toBe(true);
    expect(queries.publicLinks.circleRole).toHaveBeenCalledWith({ teamId: "team-1" });
  });

  it("lets anyone choose the shape before a link exists", () => {
    live.results.circle = CHAT_CIRCLE;
    live.results.role = { current: { role: "member" }, complete: true };

    expect(mount(CONVERSATION).canWiden).toBe(true);
  });
});
