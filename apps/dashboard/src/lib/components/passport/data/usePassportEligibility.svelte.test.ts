import { QueryCache, QueryClient } from "@tanstack/svelte-query";
import { cleanup, render } from "@testing-library/svelte";
import { Effect } from "effect";
import { flushSync } from "svelte";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PassportDataHarness from "./PassportDataHarness.test.svelte";
import { usePassportEligibility } from "./usePassportEligibility.svelte";

const api = vi.hoisted(() => ({
  getPassportEligibility: vi.fn<() => Effect.Effect<unknown, unknown>>(),
  dispose: () => Promise.resolve(),
}));

const feature = $state({ current: true });

const caller = $state({ enabled: true });

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ orgId: "org-1", memberId: "member-1" }),
}));
vi.mock("./usePassportFeature.svelte", () => ({ usePassportFeature: () => feature }));
vi.mock("$lib/effect", async () => {
  const { Context, Layer, ManagedRuntime } = await import("effect");
  const { createEffectQueryFromManagedRuntime } = await import("effect-query");
  const APIClient = Context.GenericTag<{
    Passport: { getPassportEligibility: () => Effect.Effect<unknown, unknown> };
  }>("TestAPIClient");
  const runtime = ManagedRuntime.make(
    Layer.succeed(APIClient, {
      Passport: { getPassportEligibility: () => api.getPassportEligibility() },
    }),
  );
  api.dispose = () => runtime.dispose();

  return { APIClient, eq: createEffectQueryFromManagedRuntime(runtime) };
});

const ELIGIBILITY_KEY = ["passport", "eligibility", "org-1", "member-1"];

const UNAVAILABLE = { _tag: "PassportUnavailableError", reason: "disabled" } as const;

const DB_FAILURE = { _tag: "DbError", message: "The passport could not be read" } as const;

const reported = vi.fn();

const mount = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0 } },
    queryCache: new QueryCache({ onError: reported }),
  });
  const holder: { store?: ReturnType<typeof usePassportEligibility> } = {};
  render(PassportDataHarness, {
    props: {
      queryClient,
      setup: () => {
        holder.store = usePassportEligibility(() => caller.enabled);
      },
    },
  });

  if (!holder.store) throw new Error("Expected the passport eligibility store");

  return { queryClient, store: holder.store };
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  feature.current = true;
  caller.enabled = true;
  api.getPassportEligibility.mockReset().mockReturnValue(Effect.succeed({ eligible: true }));
});

afterEach(() => cleanup());

afterAll(() => api.dispose());

describe("usePassportEligibility", () => {
  it("keys the check by workspace and member and keeps it out of the persisted cache", async () => {
    const { queryClient, store } = mount();

    await vi.waitFor(() => expect(store.eligible).toBe(true));

    const query = queryClient.getQueryCache().find({ queryKey: ELIGIBILITY_KEY, exact: true });

    expect(query?.meta).toEqual({ persist: false });
    expect(query?.options).toMatchObject({ staleTime: 120_000, refetchOnWindowFocus: true });
  });

  it("never asks while the flag is off", async () => {
    feature.current = false;

    const { store } = mount();
    await settle();

    expect(api.getPassportEligibility).not.toHaveBeenCalled();
    expect(store.eligible).toBe(false);

    feature.current = true;
    flushSync();

    await vi.waitFor(() => expect(store.eligible).toBe(true));
    expect(api.getPassportEligibility).toHaveBeenCalledTimes(1);
  });

  it("waits until the caller enables the check", async () => {
    caller.enabled = false;

    const { store } = mount();
    await settle();

    expect(api.getPassportEligibility).not.toHaveBeenCalled();

    caller.enabled = true;
    flushSync();

    await vi.waitFor(() => expect(store.eligible).toBe(true));
  });

  it("hides a cached yes once the flag turns off", async () => {
    const { store } = mount();

    await vi.waitFor(() => expect(store.eligible).toBe(true));

    feature.current = false;
    flushSync();

    expect(store.eligible).toBe(false);
  });

  it("reads an unavailable passport as not eligible without reporting an error", async () => {
    api.getPassportEligibility.mockReturnValue(Effect.fail(UNAVAILABLE));

    const { queryClient, store } = mount();

    await vi.waitFor(() =>
      expect(queryClient.getQueryState(ELIGIBILITY_KEY)?.status).toBe("success"),
    );
    expect(store.eligible).toBe(false);
    expect(reported).not.toHaveBeenCalled();
  });

  it("reads a failed check as not eligible", async () => {
    api.getPassportEligibility.mockReturnValue(Effect.fail(DB_FAILURE));

    const { queryClient, store } = mount();

    await vi.waitFor(() =>
      expect(queryClient.getQueryState(ELIGIBILITY_KEY)?.status).toBe("error"),
    );
    expect(store.eligible).toBe(false);
  });
});
