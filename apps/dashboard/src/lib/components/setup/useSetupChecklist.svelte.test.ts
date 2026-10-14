import { queries, SETUP_ITEM_SLUGS } from "@reintersect/zero";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { SetupChecklistState } from "./useSetupChecklist.svelte";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  permissions: vi.fn(),
  connections: vi.fn(),
  auth: vi.fn(),
  mutate: vi.fn(),
  pending: vi.fn(),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: mocks.read,
  useZeroMutation: () => ({ mutate: mocks.mutate, isPendingFor: mocks.pending }),
}));
vi.mock("$lib/hooks", () => ({
  useOrgPermissions: mocks.permissions,
  useCircleLanding: () => ({ complete: true, path: "/", circle: undefined }),
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: mocks.auth,
}));
vi.mock("$lib/preferences", () => ({ useAgentNoun: () => ({ lowerPlural: "agents" }) }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$app/state", () => ({ page: { url: new URL("https://example.com/") } }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("$lib/components/onboarding/useOnboardingFlow.svelte", () => ({
  ONBOARDING_FINISH_PATH_STORAGE_KEY: "finish-path",
}));
vi.mock("$lib/components/ui/settings/parts/agents/providerRow", () => ({
  needsReconnect: () => false,
}));
vi.mock("$lib/components/connections", () => ({
  connectionsInScope: () => [],
  connectionsQueryKey: (memberId: string) => [memberId],
}));
vi.mock("$lib/effect", () => ({
  ConnectionsRPCClient: {},
  eq: { queryOptions: (options: unknown) => options },
}));
vi.mock("@tanstack/svelte-query", () => ({ createQuery: mocks.connections }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.read.mockReturnValue({ current: [], complete: true });
  mocks.connections.mockReturnValue({ data: [], isPending: false });
  mocks.auth.mockReturnValue({ memberId: "me", orgId: "workspace", usesPublicEmailDomain: false });
  mocks.pending.mockReturnValue(false);
  mocks.mutate.mockResolvedValue(undefined);
});

test("shares people and invitation query shapes and disables setup reads when dismissed", () => {
  const state = $state({ dismissedAt: null as number | null, admin: true });
  mocks.permissions.mockReturnValue({
    query: { complete: true },
    get member() {
      return {
        id: "me",
        organizationId: "workspace",
        role: state.admin ? "owner" : "admin",
        setupChecklistDismissedAt: state.dismissedAt,
        setupSkippedItems: [],
      };
    },
    hasRole: () => state.admin,
  });

  const dispose = $effect.root(() => {
    const checklist = new SetupChecklistState();
    flushSync();
    const requestedQueries = () => mocks.read.mock.calls.map(([getQuery]) => getQuery());
    expect(requestedQueries()).toEqual([
      queries.orgs.current(),
      queries.people.myPeople(),
      queries.orgs.pendingInvitations({ search: undefined }),
      queries.ai.modelProviders({}),
      queries.posts.authoredInGeneralByMe({}),
      queries.replies.authoredInGeneralByMe({}),
      queries.decisions.resolvedByMe({ limit: 1 }),
      queries.integrations.workspaceIntegrations({}),
    ]);
    expect(checklist.ready).toBe(true);
    state.admin = false;
    expect(requestedQueries()[1]).toBeUndefined();
    expect(requestedQueries()[2]).toBeUndefined();
    expect(requestedQueries()[7]).toBeUndefined();
    state.dismissedAt = 100;
    expect(requestedQueries().every((query) => query === undefined)).toBe(true);
    expect(mocks.connections.mock.calls[0]?.[0]().enabled).toBe(false);
    expect(checklist.ready).toBe(false);
    expect(checklist.visible).toBe(false);
    state.dismissedAt = null;
    state.admin = true;
    expect(requestedQueries()[1]).toEqual(queries.people.myPeople());
    expect(requestedQueries()[2]).toEqual(queries.orgs.pendingInvitations({ search: undefined }));
  });

  dispose();
});

test("counts the eligible current member separately and waits for both member queries", () => {
  const state = $state({ eligible: true, memberComplete: false, peopleComplete: false });
  mocks.permissions.mockReturnValue({
    query: {
      get complete() {
        return state.memberComplete;
      },
    },
    get member() {
      return state.eligible
        ? { id: "me", organizationId: "workspace", role: "owner", setupSkippedItems: [] }
        : undefined;
    },
    hasRole: () => true,
  });
  mocks.read.mockReturnValueOnce({ current: {}, complete: true }).mockReturnValueOnce({
    current: [{ id: "other-person" }],
    get complete() {
      return state.peopleComplete;
    },
  });

  const dispose = $effect.root(() => {
    const checklist = new SetupChecklistState();
    expect(checklist.ready).toBe(false);
    state.memberComplete = true;
    expect(checklist.ready).toBe(false);
    state.peopleComplete = true;
    expect(checklist.ready).toBe(true);
    expect(checklist.items.find(({ id }) => id === "invite")?.done).toBe(true);
    state.eligible = false;
    expect(checklist.ready).toBe(false);
  });

  dispose();
});

test("waits for current membership and keeps persisted terminal checklists dormant across workspace switches", () => {
  const state = $state({
    memberComplete: false,
    memberPresent: false,
    memberId: "me",
    orgId: "workspace",
    activeMemberId: "me",
    activeOrgId: "workspace",
    completedAt: 100 as number | null,
    dismissedAt: null as number | null,
  });
  mocks.auth.mockReturnValue({
    get memberId() {
      return state.activeMemberId;
    },
    get orgId() {
      return state.activeOrgId;
    },
    usesPublicEmailDomain: false,
  });
  mocks.permissions.mockReturnValue({
    query: {
      get complete() {
        return state.memberComplete;
      },
    },
    get member() {
      return state.memberPresent
        ? {
            id: state.memberId,
            organizationId: state.orgId,
            role: "owner",
            setupChecklistCompletedAt: state.completedAt,
            setupChecklistDismissedAt: state.dismissedAt,
            setupSkippedItems: [],
          }
        : undefined;
    },
  });

  const dispose = $effect.root(() => {
    const checklist = new SetupChecklistState();
    const requestedQueries = () => mocks.read.mock.calls.map(([getQuery]) => getQuery());
    flushSync();

    expect(requestedQueries().every((query) => query === undefined)).toBe(true);
    expect(mocks.connections.mock.calls[0]?.[0]().enabled).toBe(false);
    expect(checklist.settled).toBe(false);

    state.memberPresent = true;
    state.memberComplete = true;
    flushSync();

    expect(checklist.settled).toBe(true);
    expect(requestedQueries().every((query) => query === undefined)).toBe(true);
    expect(mocks.mutate).not.toHaveBeenCalled();

    state.activeMemberId = "other-member";
    state.activeOrgId = "other-workspace";
    flushSync();

    expect(checklist.settled).toBe(false);
    expect(requestedQueries().every((query) => query === undefined)).toBe(true);

    state.memberId = "other-member";
    state.orgId = "other-workspace";
    state.completedAt = null;
    state.dismissedAt = 200;
    flushSync();

    expect(checklist.settled).toBe(true);
    expect(requestedQueries().every((query) => query === undefined)).toBe(true);

    state.dismissedAt = null;
    flushSync();

    expect(requestedQueries().filter(Boolean)).toHaveLength(8);
    expect(mocks.connections.mock.calls[0]?.[0]().enabled).toBe(true);
  });

  dispose();
});

test.each(["success", "failure"] as const)(
  "retains completion evidence until authoritative %s without retrying a rejection",
  (outcome) => {
    const state = $state({ completedAt: null as number | null, pending: false });
    mocks.permissions.mockReturnValue({
      query: { complete: true },
      get member() {
        return {
          id: "me",
          organizationId: "workspace",
          role: "owner",
          setupChecklistCompletedAt: state.completedAt,
          setupSkippedItems: ["connectors"],
        };
      },
    });
    mocks.pending.mockImplementation((memberId) => memberId === "me" && state.pending);
    mocks.mutate.mockImplementation(({ completedAt }) => {
      state.pending = true;
      state.completedAt = completedAt;
      return Promise.resolve();
    });
    mocks.read
      .mockReturnValueOnce({ current: { emailDomain: "example.test" }, complete: true })
      .mockReturnValueOnce({ current: [{ id: "another-member" }], complete: true })
      .mockReturnValueOnce({ current: [], complete: true })
      .mockReturnValueOnce({ current: [{ id: "provider" }], complete: true })
      .mockReturnValueOnce({ current: { id: "post" }, complete: true })
      .mockReturnValueOnce({ current: undefined, complete: true })
      .mockReturnValueOnce({ current: [{ id: "decision" }], complete: true })
      .mockReturnValueOnce({
        current: [{ provider: "Github", status: "Active", refreshFailedAt: null }],
        complete: true,
      });

    const dispose = $effect.root(() => {
      const checklist = new SetupChecklistState();
      const requestedQueries = () => mocks.read.mock.calls.map(([getQuery]) => getQuery());
      flushSync();

      expect(checklist.ready).toBe(true);
      expect(checklist.openItems).toEqual([]);
      expect(checklist.visible).toBe(false);
      expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
        completedAt: expect.any(Number),
        skippedItems: ["connectors"],
      });
      expect(requestedQueries().filter(Boolean)).toHaveLength(8);

      if (outcome === "failure") state.completedAt = null;
      state.pending = false;
      flushSync();

      expect(requestedQueries().filter(Boolean)).toHaveLength(outcome === "success" ? 0 : 8);
      expect(checklist.settled).toBe(true);
      expect(mocks.mutate).toHaveBeenCalledTimes(1);
    });

    dispose();
  },
);

test("persists an all-skipped checklist without starting its unused proof queries", () => {
  mocks.permissions.mockReturnValue({
    query: { complete: true },
    member: {
      id: "me",
      organizationId: "workspace",
      role: "owner",
      setupSkippedItems: SETUP_ITEM_SLUGS,
    },
  });
  mocks.read.mockReturnValue({ current: [], complete: false });
  mocks.read.mockReturnValueOnce({ current: { name: "Workspace" }, complete: true });
  mocks.connections.mockReturnValue({ isPending: true });

  const dispose = $effect.root(() => {
    const checklist = new SetupChecklistState();
    flushSync();

    expect(checklist.total).toBe(0);
    expect(checklist.ready).toBe(true);
    expect(mocks.read.mock.calls.map(([getQuery]) => getQuery()).filter(Boolean)).toEqual([
      queries.orgs.current(),
    ]);
    expect(mocks.connections.mock.calls[0]?.[0]().enabled).toBe(false);
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith({
      completedAt: expect.any(Number),
      skippedItems: SETUP_ITEM_SLUGS,
    });
  });

  dispose();
});

test("retries completion after rolled-back evidence is restored while completion is still pending", () => {
  const state = $state({ hasPost: true, completedAt: null as number | null, pending: false });
  const skippedItems = SETUP_ITEM_SLUGS.filter((slug) => slug !== "first-post");
  mocks.permissions.mockReturnValue({
    query: { complete: true },
    get member() {
      return {
        id: "me",
        organizationId: "workspace",
        role: "owner",
        setupChecklistCompletedAt: state.completedAt,
        setupSkippedItems: skippedItems,
      };
    },
  });
  mocks.pending.mockImplementation(() => state.pending);
  mocks.mutate.mockImplementation(({ completedAt }) => {
    state.pending = true;
    state.completedAt = completedAt;
    return Promise.resolve();
  });
  mocks.read
    .mockReturnValueOnce({ current: {}, complete: true })
    .mockReturnValueOnce({ current: [], complete: true })
    .mockReturnValueOnce({ current: [], complete: true })
    .mockReturnValueOnce({ current: [], complete: true })
    .mockReturnValueOnce({
      get current() {
        return state.hasPost ? { id: "post" } : undefined;
      },
      complete: true,
    })
    .mockReturnValueOnce({ current: undefined, complete: true });

  const dispose = $effect.root(() => {
    const checklist = new SetupChecklistState();
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(1);

    state.hasPost = false;
    state.completedAt = null;
    flushSync();
    expect(checklist.visible).toBe(true);

    state.hasPost = true;
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(1);

    state.pending = false;
    flushSync();
    expect(mocks.mutate).toHaveBeenCalledTimes(2);
    expect(mocks.mutate).toHaveBeenLastCalledWith({
      completedAt: expect.any(Number),
      skippedItems,
    });
  });

  dispose();
});
