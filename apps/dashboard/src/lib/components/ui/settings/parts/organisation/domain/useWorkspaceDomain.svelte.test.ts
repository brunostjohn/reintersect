import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceDomain } from "./useWorkspaceDomain.svelte";

const PREVIEW_DEBOUNCE = 300;

interface MutationMock {
  isPending: boolean;
  error: unknown;
  mutate: ReturnType<typeof vi.fn>;
}

const mocks = vi.hoisted(() => {
  const mutation = () => ({ isPending: false, error: null as unknown, mutate: vi.fn() });

  return {
    org: {
      complete: true,
      current: null as Record<string, unknown> | null,
    },
    permissions: { complete: true, role: "owner" as string | undefined },
    auth: { data: undefined as Record<string, unknown> | undefined },
    preview: {
      data: undefined as unknown,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    },
    queryFactory: { current: null as (() => Record<string, unknown>) | null },
    mutations: {
      claimWorkspaceDomain: mutation(),
      releaseWorkspaceDomain: mutation(),
      setWorkspaceDomainAutoJoin: mutation(),
    } as Record<string, MutationMock>,
  };
});

vi.mock("@reintersect/zero", () => ({ queries: { orgs: { current: vi.fn() } } }));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => mocks.org }));

vi.mock("$lib/components/authQuery", () => ({ createAuthQuery: () => mocks.auth }));

vi.mock("$lib/hooks", () => ({
  useOrgPermissions: () => ({
    query: mocks.permissions,
    get role() {
      return mocks.permissions.role;
    },
    hasRole: (role: string) => mocks.permissions.role === role,
  }),
}));

vi.mock("$lib/effect", () => ({
  WorkspaceDomainRPCClient: {},
  eq: {
    queryOptions: (options: unknown) => options,
    mutationOptions: (options: unknown) => options,
  },
}));

vi.mock("@tanstack/svelte-query", () => ({
  createQuery: (factory: () => Record<string, unknown>) => {
    mocks.queryFactory.current = factory;

    return mocks.preview;
  },
  createMutation: (factory: () => Record<string, unknown>) => {
    const [key] = factory().mutationKey as readonly string[];

    return mocks.mutations[key];
  },
}));

const createStore = () => {
  const holder = $state<{ store?: ReturnType<typeof useWorkspaceDomain> }>({});
  const cleanup = $effect.root(() => {
    holder.store = useWorkspaceDomain();
  });

  flushSync();
  const { store } = holder;
  if (!store) throw new Error("Expected a workspace domain store");

  return { cleanup, store };
};

const previewOptions = () => {
  const factory = mocks.queryFactory.current;
  if (!factory) throw new Error("Expected the preview query factory");

  return factory();
};

beforeEach(() => {
  vi.useFakeTimers();
  mocks.org.complete = true;
  mocks.org.current = { name: "Acme", emailDomain: null, letUsersJoinByDomain: false };
  mocks.permissions.complete = true;
  mocks.permissions.role = "owner";
  mocks.auth.data = { user: { email: "ada@Acme.com" } };
  mocks.preview.data = undefined;
  mocks.preview.isFetching = false;
  mocks.preview.isError = false;
  mocks.preview.refetch.mockClear();
  mocks.queryFactory.current = null;

  for (const mutation of Object.values(mocks.mutations)) {
    mutation.isPending = false;
    mutation.error = null;
    mutation.mutate.mockClear();
  }
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useWorkspaceDomain", () => {
  it("prefills the input with the owner's email domain while nothing is claimed", () => {
    const { cleanup, store } = createStore();

    expect(store.input).toBe("acme.com");
    expect(previewOptions().queryKey).toEqual(["workspaceDomainPreview", "acme.com"]);
    expect(previewOptions().enabled).toBe(true);

    cleanup();
  });

  it("waits 300 ms before previewing a freshly typed domain", () => {
    const { cleanup, store } = createStore();

    store.handleInput("Beta.io");

    expect(store.input).toBe("Beta.io");
    expect(store.previewing).toBe(true);
    expect(previewOptions().queryKey).toEqual(["workspaceDomainPreview", "acme.com"]);

    vi.advanceTimersByTime(PREVIEW_DEBOUNCE);

    expect(store.previewing).toBe(false);
    expect(previewOptions().queryKey).toEqual(["workspaceDomainPreview", "beta.io"]);

    cleanup();
  });

  it("stops previewing once a domain is claimed", () => {
    mocks.org.current = { name: "Acme", emailDomain: "acme.com", letUsersJoinByDomain: true };

    const { cleanup, store } = createStore();

    expect(store.claimedDomain).toBe("acme.com");
    expect(store.autoJoinEnabled).toBe(true);
    expect(previewOptions().enabled).toBe(false);

    cleanup();
  });

  it("turns an unclaimable preview into its reason line and blocks the claim", () => {
    mocks.preview.data = { domain: "gmail.com", claimable: false, reason: "public" };

    const { cleanup, store } = createStore();

    expect(store.reasonLine).toBe("gmail.com is a public email service, so it can't be claimed.");
    expect(store.canClaim).toBe(false);

    cleanup();
  });

  it("allows the claim once the preview says the domain is claimable", () => {
    mocks.preview.data = { domain: "acme.com", claimable: true, reason: null };

    const { cleanup, store } = createStore();

    expect(store.reasonLine).toBeNull();
    expect(store.canClaim).toBe(true);

    store.autoJoin = false;
    store.claim();

    expect(mocks.mutations.claimWorkspaceDomain.mutate).toHaveBeenCalledWith({
      domain: "acme.com",
      autoJoin: false,
    });

    cleanup();
  });

  it("flags a preview that failed and keeps the claim shut", () => {
    mocks.preview.isError = true;

    const { cleanup, store } = createStore();

    expect(store.previewFailed).toBe(true);
    expect(store.canClaim).toBe(false);
    expect(store.reasonLine).toBeNull();

    cleanup();
  });

  it("leaves the flag down on a good preview and refetches on retry", () => {
    mocks.preview.data = { domain: "acme.com", claimable: true, reason: null };

    const { cleanup, store } = createStore();

    expect(store.previewFailed).toBe(false);

    store.retryPreview();

    expect(mocks.preview.refetch).toHaveBeenCalledOnce();

    cleanup();
  });

  it("maps typed failures onto the domain copy", () => {
    mocks.mutations.claimWorkspaceDomain.error = {
      _tag: "EffectQueryFailure",
      failure: { _tag: "DomainAlreadyClaimed", domain: "acme.com" },
    };
    mocks.mutations.releaseWorkspaceDomain.error = {
      _tag: "EffectQueryFailure",
      failure: { _tag: "NotWorkspaceOwner" },
    };
    mocks.mutations.setWorkspaceDomainAutoJoin.error = { _tag: "EffectQueryDefect" };

    const { cleanup, store } = createStore();

    expect(store.claimFailure).toBe(
      "Another workspace already claimed acme.com. Ask its owner to release it.",
    );
    expect(store.releaseFailure).toBe("Only the workspace owner can change the email domain.");
    expect(store.autoJoinFailure).toBe("Couldn't change who can join. Try again.");

    cleanup();
  });

  it("releases the domain and saves auto-join through their mutations", () => {
    mocks.org.current = { name: "Acme", emailDomain: "acme.com", letUsersJoinByDomain: true };

    const { cleanup, store } = createStore();

    store.release();
    store.setAutoJoin(false);

    expect(mocks.mutations.releaseWorkspaceDomain.mutate).toHaveBeenCalledWith(undefined);
    expect(mocks.mutations.setWorkspaceDomainAutoJoin.mutate).toHaveBeenCalledWith({
      enabled: false,
    });

    cleanup();
  });

  it("separates admins from owners and stays unready until both queries land", () => {
    mocks.permissions.role = "admin";

    const admin = createStore();

    expect(admin.store.isAdmin).toBe(true);
    expect(admin.store.isOwner).toBe(false);
    admin.cleanup();

    mocks.org.complete = false;

    const loading = createStore();

    expect(loading.store.ready).toBe(false);
    loading.cleanup();
  });
});
