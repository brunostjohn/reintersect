import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import Agents from "$lib/components/ui/sidebar/agents/Agents.svelte";
import {
  agentNavigation,
  conversationFixture,
  conversationsQuery,
  favouritesState,
  makeConversations,
  offListConversationQuery,
  pinsState,
  resetConversationsQuery,
} from "$lib/components/ui/sidebar/agents/conversations.test-state.svelte";

const { CONVERSATIONS_PAGE_QUERY, conversationQuery } = vi.hoisted(() => ({
  CONVERSATIONS_PAGE_QUERY: { query: "conversationsPage" },
  conversationQuery: vi.fn(({ id }: { id: string }) => ({ query: "conversation", id })),
}));

vi.mock("@reintersect/zero", () => ({
  getInitialAgentSidebarConversationsPageQuery: () => CONVERSATIONS_PAGE_QUERY,
  queries: {
    ai: {
      conversations: vi.fn(),
      conversation: conversationQuery,
      sidebarConversations: (args: { excludedConversationIds: string[] }) => ({
        query: "overflow",
        ...args,
      }),
    },
    circles: { myCircles: vi.fn() },
    orgs: { orgMembers: vi.fn() },
  },
  mutators: { ai: {} },
}));

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({ mutate: vi.fn() }),
  usePrefetch: vi.fn(),
}));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$lib/prefetches/AgentsAllPrefetch.svelte", async () => ({
  default: (await import("$lib/components/ui/sidebar/PrefetchProbe.test.svelte")).default,
}));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$app/state", async () => {
  const { agentNavigation: navigationState } = await import("./conversations.test-state.svelte");

  return {
    page: {
      get url() {
        return new URL(`http://localhost${navigationState.pathname}`);
      },
      get state() {
        return { activeAgentConversationId: navigationState.activeAgentConversationId };
      },
    },
  };
});

vi.mock("$lib/components/zero", async () => {
  const testState = await import(
    "$lib/components/ui/sidebar/agents/conversations.test-state.svelte"
  );

  return {
    useRowSync: () => undefined,
    useZero: () => ({ mutate: vi.fn() }),
    useZeroMutation: () => ({ isPending: false, mutate: vi.fn() }),
    useZeroQuery: (getQuery: () => unknown) => {
      const requested = getQuery();
      if (requested === CONVERSATIONS_PAGE_QUERY)
        return {
          get current() {
            return testState.conversationsQuery.current.slice(0, 14).map((conversation) => ({
              id: `participant-${conversation.id}`,
              conversationId: conversation.id,
              conversation,
            }));
          },
          get loading() {
            return testState.conversationsQuery.loading;
          },
          get notFound() {
            return testState.conversationsQuery.notFound;
          },
          get incompleteWithData() {
            return testState.conversationsQuery.incompleteWithData;
          },
          get error() {
            return testState.conversationsQuery.error;
          },
          refetch: () => testState.conversationsQuery.refetch(),
        };

      return {
        get current() {
          const query = getQuery() as
            | { query: string; id?: string; excludedConversationIds?: string[] }
            | undefined;

          if (query?.query === "overflow") {
            return testState.conversationsQuery.current
              .filter(({ id }) => !query.excludedConversationIds?.includes(id))
              .slice(0, 1);
          }

          if (query === undefined) return undefined;

          return (
            testState.conversationsQuery.current.find(({ id }) => id === query.id) ??
            testState.offListConversationQuery.current
          );
        },
      };
    },
  };
});

vi.mock("$lib/components/favourites", async (importOriginal) => {
  const testState = await import(
    "$lib/components/ui/sidebar/agents/conversations.test-state.svelte"
  );

  return {
    ...(await importOriginal<typeof import("$lib/components/favourites")>()),
    useFavourites: () => ({
      get rows() {
        return testState.favouritesState.conversationIds.map((id) => ({
          memberAgentConversation: { id },
        }));
      },
      isFavourited: ({ conversationId }: { conversationId: string }) =>
        testState.favouritesState.conversationIds.includes(conversationId),
    }),
  };
});

vi.mock("$lib/components/agents/pins", async (importOriginal) => {
  const testState = await import(
    "$lib/components/ui/sidebar/agents/conversations.test-state.svelte"
  );
  const isPinned = (conversationId: string) =>
    testState.pinsState.conversations.some(({ id }) => id === conversationId);

  return {
    ...(await importOriginal<typeof import("$lib/components/agents/pins")>()),
    useConversationPins: () => ({
      get rows() {
        return testState.pinsState.conversations.map((conversation, index) => ({
          id: conversation.id,
          position: `a${index}`,
          conversation,
        }));
      },
      get ids() {
        return new Set(testState.pinsState.conversations.map(({ id }) => id));
      },
      isPinned,
      isPending: () => false,
      reorder: vi.fn(),
    }),
  };
});

vi.mock("$lib/preferences", async (importOriginal) => {
  const testState = await import(
    "$lib/components/ui/sidebar/agents/conversations.test-state.svelte"
  );

  return {
    ...(await importOriginal<typeof import("$lib/preferences")>()),
    useSidebarSections: () => ({
      isCollapsed: (section: string) =>
        section === "favourites" && testState.favouritesState.favouritesCollapsed,
      setCollapsed: vi.fn(),
    }),
  };
});

const visitConversation = (pathname: string, shallowRoutedId?: string) => {
  agentNavigation.pathname = pathname;
  agentNavigation.activeAgentConversationId = shallowRoutedId;
};

const seeMoreLink = () => screen.getByText("See more").closest("a");

const SIDEBAR_CONTEXT_KEY = Symbol.for("scn-sidebar");

const RENDER_CONTEXT = new Map<unknown, unknown>([
  [AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: "user-1" }],
  [SIDEBAR_CONTEXT_KEY, { isMobile: false, setOpenMobile: vi.fn() }],
]);

const renderAgents = () => render(Agents, { context: RENDER_CONTEXT });

beforeEach(() => {
  cleanup();
  resetConversationsQuery();
  conversationQuery.mockClear();
  visitConversation("/agents");
});

describe("Agents sidebar", () => {
  it("hides See more when the page exactly fills the sidebar", () => {
    resetConversationsQuery({ current: makeConversations(5) });

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(5);
    expect(screen.queryByText("See more")).toBeNull();
  });

  it("hides See more for a single conversation", () => {
    resetConversationsQuery({ current: makeConversations(1) });

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(1);
    expect(screen.queryByText("See more")).toBeNull();
  });

  it("shows See more once the page overflows the sidebar, without rendering the overflow", () => {
    resetConversationsQuery({ current: makeConversations(6) });

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(5);
    expect(screen.getByText("See more")).toBeTruthy();
    expect(screen.queryByText("Conversation 5")).toBeNull();
  });

  it("hides See more when the only overflow conversation is already carried", () => {
    resetConversationsQuery({ current: makeConversations(6) });
    offListConversationQuery.current = conversationFixture({
      id: "conversation-5",
      title: "Conversation 5",
      toolApprovals: [],
    });
    visitConversation("/agents/conversation-5");

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(6);
    expect(screen.queryByText("See more")).toBeNull();
  });

  it("shows See more when another conversation remains hidden after carrying the current one", () => {
    resetConversationsQuery({ current: makeConversations(7) });
    offListConversationQuery.current = conversationFixture({
      id: "conversation-5",
      title: "Conversation 5",
      toolApprovals: [],
    });
    visitConversation("/agents/conversation-5");

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(6);
    expect(screen.getByText("See more")).toBeTruthy();
  });

  it("hides See more when the current overflow conversation is in expanded favourites", () => {
    resetConversationsQuery({ current: makeConversations(6) });
    favouritesState.conversationIds = ["conversation-5"];
    visitConversation("/agents/conversation-5");

    renderAgents();

    expect(screen.queryByText("See more")).toBeNull();
  });

  it("carries the conversation being viewed when it falls outside the sidebar page", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    offListConversationQuery.current = conversationFixture({
      id: "conversation-15",
      title: "Conversation 15",
      toolApprovals: [],
    });
    visitConversation("/agents/conversation-15");

    renderAgents();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(6);
    expect(rows[0]?.textContent).toContain("Conversation 15");
    expect(rows[0]?.dataset.active).toBe("true");
    expect(screen.getByText("See more")).toBeTruthy();
  });

  it("carries a shallow-routed conversation that falls outside the sidebar page", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    offListConversationQuery.current = conversationFixture({
      id: "conversation-15",
      title: "Conversation 15",
      toolApprovals: [],
    });
    visitConversation("/agents", "conversation-15");

    renderAgents();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(6);
    expect(rows[0]?.textContent).toContain("Conversation 15");
    expect(rows[0]?.dataset.active).toBe("true");
  });

  it("keeps the carried row and its peers in place when opening updates recency", async () => {
    resetConversationsQuery({ current: makeConversations(20) });
    offListConversationQuery.current = conversationFixture({
      id: "conversation-15",
      title: "Conversation 15",
      toolApprovals: [],
    });
    visitConversation("/agents/conversation-15");

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(6);

    conversationsQuery.current = [
      conversationFixture({ id: "conversation-15", title: "Conversation 15", toolApprovals: [] }),
      ...makeConversations(20).filter(({ id }) => id !== "conversation-15"),
    ];
    await tick();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(6);
    expect(rows[0]?.textContent).toContain("Conversation 15");
    expect(rows[0]?.dataset.active).toBe("true");
  });

  it("does not carry a conversation the sidebar page already lists", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    offListConversationQuery.current = conversationFixture({
      id: "conversation-3",
      title: "Conversation 3",
      toolApprovals: [],
    });
    visitConversation("/agents/conversation-3");

    renderAgents();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(5);
    expect(rows[3]?.dataset.active).toBe("true");
    expect(conversationQuery).not.toHaveBeenCalled();
  });

  it("does not carry a conversation the Favorites section already lists", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    favouritesState.conversationIds = ["conversation-15"];
    offListConversationQuery.current = conversationFixture({
      id: "conversation-15",
      title: "Conversation 15",
      toolApprovals: [],
    });
    visitConversation("/agents/conversation-15");

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(5);
    expect(screen.queryByText("Conversation 15")).toBeNull();
    expect(conversationQuery).not.toHaveBeenCalled();
  });

  it("carries a favorited conversation while the Favorites section is collapsed", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    favouritesState.conversationIds = ["conversation-15"];
    favouritesState.favouritesCollapsed = true;
    offListConversationQuery.current = conversationFixture({
      id: "conversation-15",
      title: "Conversation 15",
      toolApprovals: [],
    });
    visitConversation("/agents/conversation-15");

    renderAgents();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(6);
    expect(rows[0]?.textContent).toContain("Conversation 15");
    expect(rows[0]?.dataset.active).toBe("true");
  });

  it("warms the full conversation list only while See more has intent", async () => {
    resetConversationsQuery({ current: makeConversations(6) });

    renderAgents();
    const link = seeMoreLink();

    if (!link) throw new Error("Expected a See more link");

    expect(screen.queryByTestId("prefetch-probe")).toBeNull();
    await fireEvent.focusIn(link);
    expect(screen.getByTestId("prefetch-probe")).toBeTruthy();
    await fireEvent.focusOut(link);
    expect(screen.queryByTestId("prefetch-probe")).toBeNull();
  });

  it("marks See more active only on the full conversation list", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    visitConversation("/agents/all");

    renderAgents();

    expect(seeMoreLink()?.dataset.active).toBe("true");
    expect(screen.getAllByTestId("agentButton")).toHaveLength(5);

    cleanup();
    visitConversation("/agents/conversation-3");

    renderAgents();

    expect(seeMoreLink()?.dataset.active).toBe("false");
  });

  it("offers a new conversation even when there are none to list", () => {
    resetConversationsQuery({ notFound: true });

    renderAgents();

    expect(screen.getByText("New Agent")).toBeTruthy();
    expect(screen.queryByText("Start a conversation and it will show up here.")).toBeNull();
    expect(screen.queryByText("See more")).toBeNull();
  });
});

describe("agent sidebar navigation stability", () => {
  it("keeps listed chats in place when participation updates the query order", async () => {
    const initial = makeConversations(7);
    resetConversationsQuery({ current: initial });
    renderAgents();
    await tick();
    const initialTitles = screen.getAllByTestId("agentButton").map((row) => row.textContent);

    conversationsQuery.current = [initial[3], ...initial.filter((_, index) => index !== 3)];
    await tick();

    expect(screen.getAllByTestId("agentButton").map((row) => row.textContent)).toEqual(
      initialTitles,
    );
  });

  it("removes chats that leave the eligible query without rearranging remaining chats", async () => {
    const initial = makeConversations(3);
    resetConversationsQuery({ current: initial });
    renderAgents();
    await tick();

    conversationsQuery.current = [initial[2], initial[0]];
    await tick();

    const titles = screen.getAllByTestId("agentButton").map((row) => row.textContent);
    expect(titles[0]).toContain("Conversation 0");
    expect(titles[1]).toContain("Conversation 2");
  });
});

it("retains the off-list chat when navigating back to a listed chat", async () => {
  resetConversationsQuery({ current: makeConversations(7) });
  offListConversationQuery.current = conversationFixture({
    id: "conversation-15",
    title: "Conversation 15",
    toolApprovals: [],
  });
  visitConversation("/agents/conversation-15");
  renderAgents();
  await tick();
  const titles = screen.getAllByTestId("agentButton").map((row) => row.textContent);

  visitConversation("/agents/conversation-2");
  await tick();

  expect(screen.getAllByTestId("agentButton").map((row) => row.textContent)).toEqual(titles);

  offListConversationQuery.current = conversationFixture({
    id: "conversation-15",
    title: "Conversation 15",
    toolApprovals: [],
    archivedAt: 1,
  });
  await tick();
  expect(screen.getAllByTestId("agentButton")).toHaveLength(5);

  offListConversationQuery.current = undefined;
  await tick();
  expect(screen.getAllByTestId("agentButton")).toHaveLength(5);
});

it("finds overflow beyond the initial page with a carried chat and multiple favourites", async () => {
  resetConversationsQuery({ current: makeConversations(9) });
  favouritesState.conversationIds = ["conversation-6", "conversation-7"];
  offListConversationQuery.current = conversationFixture({
    id: "conversation-5",
    title: "Conversation 5",
    toolApprovals: [],
  });
  visitConversation("/agents/conversation-5");
  renderAgents();
  await tick();

  visitConversation("/agents/conversation-6");
  await tick();

  expect(screen.getAllByTestId("agentButton")).toHaveLength(6);
  expect(seeMoreLink()).toBeTruthy();

  conversationsQuery.current = makeConversations(8);
  await tick();

  expect(screen.queryByText("See more")).toBeNull();

  favouritesState.favouritesCollapsed = true;
  await tick();

  expect(seeMoreLink()).toBeTruthy();
});

describe("pinned agent chats", () => {
  const pinned = (index: number) =>
    conversationFixture({
      id: `conversation-${index}`,
      title: `Conversation ${index}`,
      memberId: "member-me",
      toolApprovals: [],
    });

  it("lists pins first in pin order with five recent chats under them", () => {
    resetConversationsQuery({ current: makeConversations(10) });
    pinsState.conversations = [pinned(8), pinned(1)];

    renderAgents();

    const titles = screen.getAllByTestId("agentButton").map((row) => row.textContent?.trim());

    expect(titles).toStrictEqual([
      "Conversation 8",
      "Conversation 1",
      "Conversation 0",
      "Conversation 2",
      "Conversation 3",
      "Conversation 4",
      "Conversation 5",
    ]);
    expect(screen.getAllByLabelText("Pinned")).toHaveLength(2);
    expect(screen.getByText("See more")).toBeTruthy();
  });

  it("keeps a pinned chat in place instead of carrying it while you view it", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    pinsState.conversations = [pinned(15)];
    visitConversation("/agents/conversation-15");

    renderAgents();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(6);
    expect(rows[0]?.textContent).toContain("Conversation 15");
    expect(rows[0]?.dataset.active).toBe("true");
    expect(conversationQuery).not.toHaveBeenCalled();
  });

  it("puts an unpinned chat back in its old place instead of on top", async () => {
    resetConversationsQuery({ current: makeConversations(10) });
    pinsState.conversations = [pinned(3)];

    renderAgents();
    await tick();

    pinsState.conversations = [];
    await tick();

    expect(
      screen.getAllByTestId("agentButton").map((row) => row.textContent?.trim()),
    ).toStrictEqual([
      "Conversation 0",
      "Conversation 1",
      "Conversation 2",
      "Conversation 3",
      "Conversation 4",
    ]);
  });

  it("carries the chat you're in once you unpin it, and stops when you pin it again", async () => {
    resetConversationsQuery({ current: makeConversations(20) });
    offListConversationQuery.current = pinned(15);
    pinsState.conversations = [pinned(15)];
    visitConversation("/agents/conversation-15");

    renderAgents();
    await tick();

    pinsState.conversations = [];
    await tick();

    const carried = screen.getAllByTestId("agentButton");

    expect(carried).toHaveLength(6);
    expect(carried[0]?.textContent).toContain("Conversation 15");
    expect(screen.queryByLabelText("Pinned")).toBeNull();

    pinsState.conversations = [pinned(15)];
    await tick();

    const repinned = screen.getAllByTestId("agentButton");

    expect(repinned).toHaveLength(6);
    expect(repinned[0]?.textContent).toContain("Conversation 15");
    expect(screen.getAllByLabelText("Pinned")).toHaveLength(1);
  });

  it("hides See more when the only chat beyond the recent list is pinned", () => {
    resetConversationsQuery({ current: makeConversations(6) });
    pinsState.conversations = [pinned(5)];

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(6);
    expect(screen.queryByText("See more")).toBeNull();
  });
});
