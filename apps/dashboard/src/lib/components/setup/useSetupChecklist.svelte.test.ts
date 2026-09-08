import { queries } from "@reintersect/zero";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { useSetupChecklist } from "./useSetupChecklist.svelte";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  permissions: vi.fn(),
  connections: vi.fn(),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: mocks.read,
  useZeroMutation: () => ({ mutate: vi.fn() }),
}));
vi.mock("$lib/hooks", () => ({
  useOrgPermissions: mocks.permissions,
  useCircleLanding: () => ({ complete: true, path: "/", circle: undefined }),
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "me", usesPublicEmailDomain: false }),
}));
vi.mock("$lib/preferences", () => ({ useAgentNoun: () => ({ lowerPlural: "agents" }) }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$app/state", () => ({ page: { url: new URL("https://example.com/") } }));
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
});

test("shares people and invitation query shapes and disables setup reads when dismissed", () => {
  const state = $state({ dismissedAt: null as number | null, admin: true });
  mocks.permissions.mockReturnValue({
    query: { complete: true },
    get member() {
      return { setupChecklistDismissedAt: state.dismissedAt, setupSkippedItems: [] };
    },
    hasRole: () => state.admin,
  });

  const dispose = $effect.root(() => {
    const checklist = useSetupChecklist();
    flushSync();
    const requestedQueries = () => mocks.read.mock.calls.map(([getQuery]) => getQuery());
    expect(requestedQueries()).toEqual([
      queries.orgs.current(),
      queries.people.myPeople(),
      queries.orgs.pendingInvitations({ search: undefined }),
      queries.ai.modelProviders({}),
      queries.posts.authoredByMe({ limit: 2 }),
      queries.replies.authoredByMe({ limit: 1 }),
      queries.decisions.resolvedByMe({ limit: 1 }),
      queries.integrations.workspaceIntegrations({}),
    ]);
    expect(checklist.ready).toBe(true);
    state.admin = false;
    expect(requestedQueries()[2]).toBeUndefined();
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
      return state.eligible ? { setupSkippedItems: [] } : undefined;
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
    const checklist = useSetupChecklist();
    expect(checklist.ready).toBe(false);
    state.memberComplete = true;
    expect(checklist.ready).toBe(false);
    state.peopleComplete = true;
    expect(checklist.ready).toBe(true);
    expect(checklist.items.find(({ id }) => id === "invite")?.done).toBe(true);
    state.eligible = false;
    expect(checklist.items.find(({ id }) => id === "invite")?.done).toBe(false);
  });

  dispose();
});
