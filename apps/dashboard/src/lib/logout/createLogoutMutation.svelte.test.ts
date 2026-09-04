import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLogoutMutation } from "$lib/logout/createLogoutMutation.svelte";

const mocks = vi.hoisted(() => ({
  captureException: vi.fn(),
  clearBadge: vi.fn(() => Promise.resolve()),
  resetQueries: vi.fn(() => Promise.resolve()),
  dropAllDatabases: vi.fn(() => Promise.resolve({ errors: [] })),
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
  zeroClose: vi.fn(() => Promise.resolve()),
}));

vi.mock("@reintersect/zero-svelte", () => ({
  ZERO_CONTEXT_KEY: Symbol("zero"),
  useZero: mocks.useZero,
}));

vi.mock("svelte", () => ({
  hasContext: mocks.hasZeroContext,
}));

vi.mock("@reintersect/database/zero", () => ({
  dropAllDatabases: mocks.dropAllDatabases,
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
  useQueryClient: () => ({ resetQueries: mocks.resetQueries }),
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
vi.mock("$lib/push", () => ({
  unregisterCurrentPushSubscription: mocks.unregisterCurrentPushSubscription,
}));

describe("createLogoutMutation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.clearBadge.mockResolvedValue(undefined);
    mocks.dropAllDatabases.mockResolvedValue({ errors: [] });
    mocks.hasZeroContext.mockReturnValue(true);
    mocks.signOut.mockResolvedValue({ data: undefined, error: null });
    mocks.useZero.mockReturnValue({ close: mocks.zeroClose });
    mocks.zeroClose.mockResolvedValue(undefined);
  });

  it("signs out before destructive cleanup and navigation", async () => {
    const order: string[] = [];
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
      return Promise.resolve({ errors: [] });
    });
    mocks.signOut.mockImplementation(() => {
      order.push("sign-out");
      return Promise.resolve({ data: undefined, error: null });
    });
    mocks.resetQueries.mockImplementation(() => {
      order.push("queries");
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

    const mutation = createLogoutMutation({
      redirectTo: "/signed-out",
      unregisterCurrentDevice,
    });
    await mutation.mutateAsync();

    expect(order).toEqual([
      "unregister",
      "sign-out",
      "zero",
      "databases",
      "queries",
      "app-badge",
      "navigate",
    ]);
    expect(mocks.goto).toHaveBeenCalledWith("/signed-out");
    expect(mocks.posthogReset).toHaveBeenCalledOnce();
  });

  it("continues signing out when cleanup fails", async () => {
    const unregisterCurrentDevice = vi.fn(() => Promise.reject(new Error("unregister failed")));
    mocks.zeroClose.mockRejectedValueOnce(new Error("zero failed"));
    mocks.dropAllDatabases.mockRejectedValueOnce(new Error("database cleanup failed"));

    const mutation = createLogoutMutation({
      unregisterCurrentDevice,
    });
    await expect(mutation.mutateAsync()).resolves.toBeUndefined();

    expect(mocks.captureException).toHaveBeenCalledTimes(3);
    expect(mocks.clearBadge).toHaveBeenCalledOnce();
    expect(mocks.resetQueries).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledWith("/auth");
  });

  it("fails and keeps the user signed in when the sign-out request fails", async () => {
    const signOutError = new Error("sign out failed");
    mocks.signOut.mockResolvedValueOnce({ data: undefined, error: signOutError });

    const mutation = createLogoutMutation();
    await expect(mutation.mutateAsync()).rejects.toBe(signOutError);

    expect(mocks.captureException).toHaveBeenCalledWith(signOutError);
    expect(mocks.resetQueries).toHaveBeenCalledOnce();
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
    expect(mocks.resetQueries).toHaveBeenCalledOnce();
    expect(mocks.zeroClose).not.toHaveBeenCalled();
    expect(mocks.dropAllDatabases).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("signs out outside the authenticated Zero context", async () => {
    mocks.hasZeroContext.mockReturnValue(false);

    const mutation = createLogoutMutation();
    await mutation.mutateAsync();

    expect(mocks.useZero).not.toHaveBeenCalled();
    expect(mocks.clearBadge).toHaveBeenCalledOnce();
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledWith("/auth");
  });
});
