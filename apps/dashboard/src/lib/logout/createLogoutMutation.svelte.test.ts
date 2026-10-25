import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLogoutMutation } from "$lib/logout/createLogoutMutation.svelte";

const mocks = vi.hoisted(() => ({
  captureException: vi.fn(),
  clearBadge: vi.fn(() => Promise.resolve()),
  clearPreviewHistories: vi.fn(),
  dropAllDatabases: vi.fn(() => Promise.resolve({ dropped: [], errors: [] as unknown[] })),
  removeQueries: vi.fn(),
  resetQueries: vi.fn(() => Promise.resolve()),
  goto: vi.fn(() => Promise.resolve()),
  hasZeroContext: vi.fn(() => true),
  posthogReset: vi.fn(),
  setBadgeCount: vi.fn(() => Promise.resolve()),
  signOut: vi.fn<() => Promise<{ data: undefined; error: Error | null }>>(() =>
    Promise.resolve({ data: undefined, error: null }),
  ),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  unregisterCurrentPushSubscription: vi.fn(() => Promise.resolve()),
  useZero: vi.fn(),
  waitForServerMutations: vi.fn<
    (options?: { readonly signal?: AbortSignal; readonly timeoutMs?: number }) => Promise<void>
  >(() => Promise.resolve()),
  zeroClose: vi.fn(() => Promise.resolve()),
}));

vi.mock("@reintersect/database/zero", () => ({
  dropAllDatabases: mocks.dropAllDatabases,
}));

vi.mock("@reintersect/zero-svelte", () => ({
  ZERO_CONTEXT_KEY: Symbol("zero"),
  useZero: mocks.useZero,
}));

vi.mock("svelte", () => ({
  hasContext: mocks.hasZeroContext,
}));

vi.mock("@sentry/sveltekit", () => ({
  captureException: mocks.captureException,
}));

interface MutationMockOptions {
  mutationFn: () => Promise<unknown>;
  onSuccess?: () => void;
  onError?: () => void;
}

vi.mock("@tanstack/svelte-query", () => ({
  createMutation: (getOptions: () => MutationMockOptions) => {
    const options = getOptions();
    return {
      mutateAsync: async () => {
        try {
          const result = await options.mutationFn();
          options.onSuccess?.();
          return result;
        } catch (error) {
          options.onError?.();
          throw error;
        }
      },
    };
  },
  useQueryClient: () => ({
    removeQueries: mocks.removeQueries,
    resetQueries: mocks.resetQueries,
  }),
}));

vi.mock("@todesktop/client-core", () => ({
  app: { setBadgeCount: mocks.setBadgeCount },
}));

vi.mock("svelte-sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/authClient", () => ({ auth: { signOut: mocks.signOut } }));
vi.mock("$lib/hooks", () => ({ useIsDesktop: () => ({ current: false }) }));
vi.mock("$lib/posthog", () => ({ posthog: { reset: mocks.posthogReset } }));
vi.mock("$lib/pwa/badge", () => ({ clearBadge: mocks.clearBadge }));
vi.mock("$lib/components/agents/panel/browser/previewHistoryStorage", () => ({
  clearPreviewHistories: mocks.clearPreviewHistories,
}));
vi.mock("$lib/push", () => ({
  unregisterCurrentPushSubscription: mocks.unregisterCurrentPushSubscription,
}));

describe("createLogoutMutation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.clearBadge.mockResolvedValue(undefined);
    mocks.hasZeroContext.mockReturnValue(true);
    mocks.signOut.mockResolvedValue({ data: undefined, error: null });
    mocks.useZero.mockReturnValue({
      close: mocks.zeroClose,
      waitForServerMutations: mocks.waitForServerMutations,
    });
    mocks.waitForServerMutations.mockResolvedValue(undefined);
    mocks.zeroClose.mockResolvedValue(undefined);
    mocks.dropAllDatabases.mockResolvedValue({ dropped: [], errors: [] });
  });

  it("purges user queries and all local Zero databases after successful sign-out", async () => {
    const order: string[] = [];
    mocks.waitForServerMutations.mockImplementation(() => {
      order.push("mutations");
      return Promise.resolve();
    });
    mocks.zeroClose.mockImplementation(() => {
      order.push("zero");
      return Promise.resolve();
    });
    const unregisterCurrentDevice = vi.fn(() => {
      order.push("unregister");
      return Promise.resolve();
    });
    mocks.dropAllDatabases.mockImplementation(() => {
      order.push("databases");
      return Promise.resolve({ dropped: [], errors: [] });
    });
    mocks.signOut.mockImplementation(() => {
      order.push("sign-out");
      return Promise.resolve({ data: undefined, error: null });
    });
    mocks.removeQueries.mockImplementation(() => {
      order.push("queries");
    });
    mocks.resetQueries.mockImplementation(() => {
      order.push("auth-query");
      return Promise.resolve();
    });
    mocks.clearBadge.mockImplementation(() => {
      order.push("app-badge");
      return Promise.resolve();
    });
    mocks.goto.mockImplementation(() => {
      order.push("navigate");
      return Promise.resolve();
    });
    mocks.clearPreviewHistories.mockImplementation(() => {
      order.push("preview-history");
    });

    const mutation = createLogoutMutation({
      redirectTo: "/signed-out",
      unregisterCurrentDevice,
    });
    await mutation.mutateAsync();
    await vi.waitFor(() => expect(mocks.clearBadge).toHaveBeenCalledOnce());

    expect(order).toEqual([
      "unregister",
      "mutations",
      "sign-out",
      "queries",
      "auth-query",
      "navigate",
      "preview-history",
      "zero",
      "databases",
      "app-badge",
    ]);
    expect(mocks.goto).toHaveBeenCalledWith("/signed-out");
    expect(mocks.posthogReset).toHaveBeenCalledOnce();
    expect(mocks.waitForServerMutations).toHaveBeenCalledExactlyOnceWith({ timeoutMs: 1500 });
    expect(mocks.resetQueries).toHaveBeenCalledExactlyOnceWith({
      exact: true,
      queryKey: ["authContext"],
    });

    const [{ predicate }] = mocks.removeQueries.mock.calls[0] ?? [];
    expect(predicate({ queryKey: ["authContext"] })).toBe(false);
    expect(predicate({ queryKey: ["posts"] })).toBe(true);
  });

  it("waits for server mutations before signing out", async () => {
    const settle = Promise.withResolvers<void>();
    mocks.waitForServerMutations.mockReturnValueOnce(settle.promise);

    const mutation = createLogoutMutation();
    const logout = mutation.mutateAsync();

    await vi.waitFor(() => expect(mocks.waitForServerMutations).toHaveBeenCalledOnce());
    expect(mocks.signOut).not.toHaveBeenCalled();

    settle.resolve();
    await logout;

    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it("continues signing out when the server mutation wait fails", async () => {
    mocks.waitForServerMutations.mockRejectedValueOnce(new Error("mutation failed"));

    const mutation = createLogoutMutation();
    await expect(mutation.mutateAsync()).resolves.toBeUndefined();

    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(mocks.zeroClose).toHaveBeenCalledOnce();
  });

  it("takes the final mutation barrier after unregistering the device", async () => {
    const unregister = Promise.withResolvers<void>();
    const mutation = createLogoutMutation({
      unregisterCurrentDevice: () => unregister.promise,
    });
    const logout = mutation.mutateAsync();

    await Promise.resolve();
    expect(mocks.waitForServerMutations).not.toHaveBeenCalled();

    unregister.resolve();
    await logout;

    expect(mocks.waitForServerMutations).toHaveBeenCalledOnce();
  });

  it("continues signing out when cleanup fails", async () => {
    const unregisterCurrentDevice = vi.fn(() => Promise.reject(new Error("unregister failed")));
    const databaseError = new Error("database cleanup failed");
    mocks.zeroClose.mockRejectedValueOnce(new Error("zero failed"));
    mocks.dropAllDatabases.mockResolvedValueOnce({
      dropped: [],
      errors: [databaseError],
    });

    const mutation = createLogoutMutation({
      unregisterCurrentDevice,
    });
    await expect(mutation.mutateAsync()).resolves.toBeUndefined();
    await vi.waitFor(() => expect(mocks.clearBadge).toHaveBeenCalledOnce());

    expect(mocks.captureException).toHaveBeenCalledTimes(3);
    expect(mocks.captureException).toHaveBeenCalledWith(databaseError);
    expect(mocks.removeQueries).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledWith("/auth");
  });

  it("reports a failed global Zero database purge and finishes local cleanup", async () => {
    const databaseError = new Error("database registry unavailable");
    mocks.dropAllDatabases.mockRejectedValueOnce(databaseError);

    const mutation = createLogoutMutation();
    await expect(mutation.mutateAsync()).resolves.toBeUndefined();
    await vi.waitFor(() => expect(mocks.clearBadge).toHaveBeenCalledOnce());

    expect(mocks.captureException).toHaveBeenCalledWith(databaseError);
  });

  it("fails and keeps the user signed in when the sign-out request fails", async () => {
    const signOutError = new Error("sign out failed");
    mocks.signOut.mockResolvedValueOnce({ data: undefined, error: signOutError });

    const mutation = createLogoutMutation();
    await expect(mutation.mutateAsync()).rejects.toBe(signOutError);

    expect(mocks.captureException).toHaveBeenCalledWith(signOutError);
    expect(mocks.resetQueries).toHaveBeenCalledExactlyOnceWith({
      exact: true,
      queryKey: ["authContext"],
    });
    expect(mocks.removeQueries).not.toHaveBeenCalled();
    expect(mocks.zeroClose).not.toHaveBeenCalled();
    expect(mocks.dropAllDatabases).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledOnce();
    expect(mocks.posthogReset).not.toHaveBeenCalled();
  });

  it("preserves Zero when the sign-out request rejects", async () => {
    const signOutError = new Error("sign out transport failed");
    mocks.signOut.mockRejectedValueOnce(signOutError);

    const mutation = createLogoutMutation();
    await expect(mutation.mutateAsync()).rejects.toBe(signOutError);

    expect(mocks.captureException).toHaveBeenCalledWith(signOutError);
    expect(mocks.resetQueries).toHaveBeenCalledExactlyOnceWith({
      exact: true,
      queryKey: ["authContext"],
    });
    expect(mocks.removeQueries).not.toHaveBeenCalled();
    expect(mocks.zeroClose).not.toHaveBeenCalled();
    expect(mocks.dropAllDatabases).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("signs out outside the authenticated Zero context", async () => {
    mocks.hasZeroContext.mockReturnValue(false);

    const mutation = createLogoutMutation();
    await mutation.mutateAsync();
    await vi.waitFor(() => expect(mocks.clearBadge).toHaveBeenCalledOnce());

    expect(mocks.useZero).not.toHaveBeenCalled();
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(mocks.dropAllDatabases).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledWith("/auth");
  });

  it("completes navigation while IndexedDB cleanup remains blocked", async () => {
    mocks.dropAllDatabases.mockImplementationOnce(() => new Promise(() => {}));

    const mutation = createLogoutMutation();
    await expect(mutation.mutateAsync()).resolves.toBeUndefined();

    expect(mocks.goto).toHaveBeenCalledWith("/auth");
    expect(mocks.removeQueries).toHaveBeenCalledOnce();
    expect(mocks.resetQueries).toHaveBeenCalledOnce();
    expect(mocks.toastSuccess).toHaveBeenCalledOnce();
  });
});
