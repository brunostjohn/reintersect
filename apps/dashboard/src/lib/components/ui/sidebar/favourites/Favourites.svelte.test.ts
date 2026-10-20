import type { FavouriteRow } from "$lib/components/favourites";
import { cleanup, render, screen, within } from "@testing-library/svelte";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import Favourites from "$lib/components/ui/sidebar/favourites/Favourites.svelte";
import { readStateFixture, teamHeadFixture, turnStateFixture } from "$lib/story/turnStateFixtures";

const { favouritesState, mutate, anyStub } = vi.hoisted(() => {
  const stub: unknown = new Proxy(() => stub, {
    get: (_target, key) => (key === "then" ? undefined : stub),
    apply: () => ({}),
  });

  return {
    favouritesState: { rows: [] as FavouriteRow[] },
    mutate: vi.fn((_mutation: unknown) => ({
      client: Promise.resolve({ type: "success" as const }),
      server: Promise.resolve({ type: "success" as const }),
    })),
    anyStub: stub,
  };
});

vi.mock("$app/navigation", () => ({ goto: vi.fn(), preloadCode: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$app/state", () => ({
  navigating: { to: null },
  page: { url: new URL("http://localhost/"), state: {} },
}));

vi.mock("$lib/stores/idle.svelte", () => ({ useIsIdle: () => ({ current: false }) }));

vi.mock("$lib/prefetches/useCircleEntryPrefetch.svelte", () => ({
  useCircleEntryPrefetch: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({ queries: anyStub, mutators: anyStub }));

vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({ mutate }),
  usePrefetch: vi.fn(),
}));

vi.mock("$lib/components/zero", () => ({
  useRowSync: () => undefined,
  useZero: () => ({ mutate }),
  useZeroQuery: () => ({ current: undefined }),
  useZeroMutation: () => ({ isPending: false, isPendingFor: () => false, mutate: vi.fn() }),
}));

vi.mock("$lib/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/hooks")>()),
  useCircleAmbientActivity: () => ({ isUnread: false }),
  useCircleReadState: () => ({ isUnread: false, markRead: vi.fn() }),
  useUnreadCounts: () => ({ circleCounts: { "team-1": 2 } }),
}));

vi.mock("$lib/components/favourites", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/components/favourites")>()),
  useFavourites: () => ({
    get rows() {
      return favouritesState.rows;
    },
    incompleteWithData: false,
    isPendingFor: () => false,
    isFavourited: () => true,
    isTogglePending: () => false,
    canMove: () => false,
    rowFor: () => undefined,
    toggle: vi.fn(),
    move: vi.fn(),
    reorder: vi.fn(),
  }),
}));

const TEAM_ROW = {
  id: "favourite-team",
  position: "a0",
  teamId: "team-1",
  personId: null,
  memberAgentConversationId: null,
  team: {
    id: "team-1",
    name: "All Hands",
    slug: "all-hands",
    emoji: "🙌",
    visibility: "public",
    messageBoardActivity: undefined,
    ...teamHeadFixture({ id: "team-1" }),
    teamMembers: {
      id: "team-member-1",
      teamId: "team-1",
      memberId: "member-me",
      ...readStateFixture({ id: "team-member-1" }),
      notificationMode: null,
      notificationsMutedAt: null,
      notificationsMutedUntil: null,
    },
  },
} as never as FavouriteRow;

const PERSON_ROW = {
  id: "favourite-person",
  position: "a1",
  teamId: null,
  personId: "member-2",
  memberAgentConversationId: null,
  person: {
    id: "member-2",
    user: {
      id: "user-2",
      firstName: "Fabia",
      lastName: "Becaus",
      name: "Fabia Becaus",
      image: null,
    },
    fromConversations: undefined,
  },
} as never as FavouriteRow;

const CONVERSATION_ROW = {
  id: "favourite-conversation",
  position: "a2",
  teamId: null,
  personId: null,
  memberAgentConversationId: "conversation-1",
  memberAgentConversation: {
    id: "conversation-1",
    title: "Ship the thing",
    memberId: "member-me",
    ...turnStateFixture({ id: "conversation-1" }),
    readStates: undefined,
    mutes: undefined,
    member: undefined,
    sharedWithMembers: [],
    sharedWithCircles: [],
    toolApprovals: [],
  },
} as never as FavouriteRow;

const CONTEXT = new Map<unknown, unknown>([
  [AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: "user-1" }],
  [
    Symbol.for("scn-sidebar"),
    { state: "expanded", open: true, isMobile: false, setOpenMobile: vi.fn() },
  ],
]);

const renderFavourites = () => render(Favourites, { context: CONTEXT });

const rowTestIds = (group: HTMLElement) =>
  within(group)
    .getAllByTestId(/^(circleButton|personButton|agentButton)$/)
    .map((element) => element.dataset.testid);

beforeAll(() => {
  HTMLElement.prototype.animate ??= () => ({ cancel: vi.fn() }) as never;
  HTMLElement.prototype.getAnimations ??= () => [];
});

beforeEach(() => {
  cleanup();
  favouritesState.rows = [];
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class IntersectionObserverStub {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Favourites sidebar", () => {
  it("renders nothing without favourites", () => {
    renderFavourites();

    expect(screen.queryByTestId("favouritesSidebar")).toBeNull();
    expect(screen.queryByText("Favorites")).toBeNull();
  });

  it("routes each favourite kind to its sidebar row in query order", () => {
    favouritesState.rows = [TEAM_ROW, PERSON_ROW, CONVERSATION_ROW];

    renderFavourites();

    const group = screen.getByTestId("favouritesSidebar");

    expect(within(group).getByText("Favorites")).toBeTruthy();
    expect(rowTestIds(group)).toStrictEqual(["circleButton", "personButton", "agentButton"]);
    expect(within(group).getByText("All Hands")).toBeTruthy();
    expect(within(group).getByText("Fabia Becaus")).toBeTruthy();
    expect(within(group).getByText("Ship the thing")).toBeTruthy();
    expect(within(group).getByText("2")).toBeTruthy();
    expect(group.querySelectorAll("li[data-favourite-row]")).toHaveLength(3);
  });

  it("follows the stored order rather than the kind", () => {
    favouritesState.rows = [CONVERSATION_ROW, TEAM_ROW];

    renderFavourites();

    expect(rowTestIds(screen.getByTestId("favouritesSidebar"))).toStrictEqual([
      "agentButton",
      "circleButton",
    ]);
  });
});
