import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "$app/state";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import Agents from "$lib/components/ui/sidebar/agents/Agents.svelte";
import {
  conversationsQuery,
  favouritesState,
  makeConversations,
  offListConversationQuery,
  resetConversationsQuery,
} from "$lib/components/ui/sidebar/agents/conversations.test-state.svelte";

const { CONVERSATIONS_PAGE_QUERY, conversationQuery } = vi.hoisted(() => ({
  CONVERSATIONS_PAGE_QUERY: { query: "conversationsPage" },
  conversationQuery: vi.fn(({ id }: { id: string }) => ({ query: "conversation", id })),
}));

vi.mock("@reintersect/zero", () => ({
  getInitialAgentSidebarConversationsPageQuery: () => CONVERSATIONS_PAGE_QUERY,
  queries: {
    ai: { conversations: vi.fn(), conversation: conversationQuery },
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

vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/agents"), state: {} },
}));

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
            return testState.conversationsQuery.current.map((conversation) => ({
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
          return requested === undefined ? undefined : testState.offListConversationQuery.current;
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
      isFavourited: ({ conversationId }: { conversationId: string }) =>
        testState.favouritesState.conversationIds.includes(conversationId),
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
  page.url.href = `http://localhost${pathname}`;
  Object.assign(page.state, { activeAgentConversationId: shallowRoutedId });
};

const seeMoreLink = () => screen.getByText("See more").closest("a");

const AUTH_CONTEXT = new Map([
  [AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: "user-1" }],
]);

const renderAgents = () => render(Agents, { context: AUTH_CONTEXT });

beforeEach(() => {
  cleanup();
  resetConversationsQuery();
  conversationQuery.mockClear();
  visitConversation("/agents");
});

describe("Agents sidebar", () => {
  it("hides See more when the page exactly fills the sidebar", () => {
    resetConversationsQuery({ current: makeConversations(10) });

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(10);
    expect(screen.queryByText("See more")).toBeNull();
  });

  it("hides See more for a single conversation", () => {
    resetConversationsQuery({ current: makeConversations(1) });

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(1);
    expect(screen.queryByText("See more")).toBeNull();
  });

  it("shows See more once the page overflows the sidebar, without rendering the overflow", () => {
    resetConversationsQuery({ current: makeConversations(11) });

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(10);
    expect(screen.getByText("See more")).toBeTruthy();
    expect(screen.queryByText("Conversation 10")).toBeNull();
  });

  it("hides See more when the only overflow conversation is already pinned", () => {
    resetConversationsQuery({ current: makeConversations(11) });
    offListConversationQuery.current = {
      id: "conversation-10",
      title: "Conversation 10",
      ongoingStreamId: null,
      toolApprovals: [],
    };
    visitConversation("/agents/conversation-10");

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(11);
    expect(screen.queryByText("See more")).toBeNull();
  });

  it("shows See more when another conversation remains hidden after pinning the current one", () => {
    resetConversationsQuery({ current: makeConversations(12) });
    offListConversationQuery.current = {
      id: "conversation-10",
      title: "Conversation 10",
      ongoingStreamId: null,
      toolApprovals: [],
    };
    visitConversation("/agents/conversation-10");

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(11);
    expect(screen.getByText("See more")).toBeTruthy();
  });

  it("hides See more when the current overflow conversation is in expanded favourites", () => {
    resetConversationsQuery({ current: makeConversations(11) });
    favouritesState.conversationIds = ["conversation-10"];
    visitConversation("/agents/conversation-10");

    renderAgents();

    expect(screen.queryByText("See more")).toBeNull();
  });

  it("pins the conversation being viewed when it falls outside the sidebar page", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    offListConversationQuery.current = {
      id: "conversation-15",
      title: "Conversation 15",
      ongoingStreamId: null,
      toolApprovals: [],
    };
    visitConversation("/agents/conversation-15");

    renderAgents();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(11);
    expect(rows[0]?.textContent).toContain("Conversation 15");
    expect(rows[0]?.dataset.active).toBe("true");
    expect(screen.getByText("See more")).toBeTruthy();
  });

  it("pins a shallow-routed conversation that falls outside the sidebar page", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    offListConversationQuery.current = {
      id: "conversation-15",
      title: "Conversation 15",
      ongoingStreamId: null,
      toolApprovals: [],
    };
    visitConversation("/agents", "conversation-15");

    renderAgents();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(11);
    expect(rows[0]?.textContent).toContain("Conversation 15");
    expect(rows[0]?.dataset.active).toBe("true");
  });

  it("collapses the pinned row into the list once the conversation becomes recent", async () => {
    resetConversationsQuery({ current: makeConversations(20) });
    offListConversationQuery.current = {
      id: "conversation-15",
      title: "Conversation 15",
      ongoingStreamId: null,
      toolApprovals: [],
    };
    visitConversation("/agents/conversation-15");

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(11);

    conversationsQuery.current = [
      {
        id: "conversation-15",
        title: "Conversation 15",
        ongoingStreamId: null,
        toolApprovals: [],
      },
      ...makeConversations(20).filter(({ id }) => id !== "conversation-15"),
    ];
    await tick();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(10);
    expect(rows[0]?.textContent).toContain("Conversation 15");
    expect(rows[0]?.dataset.active).toBe("true");
  });

  it("does not pin a conversation the sidebar page already lists", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    offListConversationQuery.current = {
      id: "conversation-3",
      title: "Conversation 3",
      ongoingStreamId: null,
      toolApprovals: [],
    };
    visitConversation("/agents/conversation-3");

    renderAgents();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(10);
    expect(rows[3]?.dataset.active).toBe("true");
    expect(conversationQuery).not.toHaveBeenCalled();
  });

  it("does not pin a conversation the Favorites section already lists", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    favouritesState.conversationIds = ["conversation-15"];
    offListConversationQuery.current = {
      id: "conversation-15",
      title: "Conversation 15",
      ongoingStreamId: null,
      toolApprovals: [],
    };
    visitConversation("/agents/conversation-15");

    renderAgents();

    expect(screen.getAllByTestId("agentButton")).toHaveLength(10);
    expect(screen.queryByText("Conversation 15")).toBeNull();
    expect(conversationQuery).not.toHaveBeenCalled();
  });

  it("pins a favorited conversation while the Favorites section is collapsed", () => {
    resetConversationsQuery({ current: makeConversations(20) });
    favouritesState.conversationIds = ["conversation-15"];
    favouritesState.favouritesCollapsed = true;
    offListConversationQuery.current = {
      id: "conversation-15",
      title: "Conversation 15",
      ongoingStreamId: null,
      toolApprovals: [],
    };
    visitConversation("/agents/conversation-15");

    renderAgents();

    const rows = screen.getAllByTestId("agentButton");

    expect(rows).toHaveLength(11);
    expect(rows[0]?.textContent).toContain("Conversation 15");
    expect(rows[0]?.dataset.active).toBe("true");
  });

  it("warms the full conversation list only while See more has intent", async () => {
    resetConversationsQuery({ current: makeConversations(11) });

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
    expect(screen.getAllByTestId("agentButton")).toHaveLength(10);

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
