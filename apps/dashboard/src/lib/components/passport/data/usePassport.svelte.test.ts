import { toScene } from "@reintersect/passport-svelte";
import { makePassportFixture, PASSPORT_FIXTURES } from "@reintersect/passport-svelte/fixtures";
import { QueryCache, QueryClient } from "@tanstack/svelte-query";
import { cleanup, render } from "@testing-library/svelte";
import { Effect } from "effect";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PassportDataHarness from "./PassportDataHarness.test.svelte";
import { usePassport } from "./usePassport.svelte";

const api = vi.hoisted(() => ({
  getPassport: vi.fn<() => Effect.Effect<unknown, unknown>>(),
  dispose: () => Promise.resolve(),
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ orgId: "org-1", memberId: "member-1" }),
}));
vi.mock("@reintersect/passport-svelte", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@reintersect/passport-svelte")>();

  return { ...actual, toScene: vi.fn(actual.toScene) };
});
vi.mock("$lib/effect", async () => {
  const { Context, Layer, ManagedRuntime } = await import("effect");
  const { createEffectQueryFromManagedRuntime } = await import("effect-query");
  const APIClient = Context.GenericTag<{
    Passport: { getPassport: () => Effect.Effect<unknown, unknown> };
  }>("TestAPIClient");
  const runtime = ManagedRuntime.make(
    Layer.succeed(APIClient, { Passport: { getPassport: () => api.getPassport() } }),
  );
  api.dispose = () => runtime.dispose();

  return { APIClient, eq: createEffectQueryFromManagedRuntime(runtime) };
});

const THIN = makePassportFixture(PASSPORT_FIXTURES.thin);

const SMALL = makePassportFixture(PASSPORT_FIXTURES.small);

const UNAVAILABLE = { _tag: "PassportUnavailableError", reason: "not_eligible" } as const;

const DB_FAILURE = { _tag: "DbError", message: "The passport could not be read" } as const;

const reported = vi.fn();

const mount = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0 } },
    queryCache: new QueryCache({ onError: reported }),
  });
  const holder: { store?: ReturnType<typeof usePassport> } = {};
  render(PassportDataHarness, {
    props: {
      queryClient,
      setup: () => {
        holder.store = usePassport();
      },
    },
  });

  if (!holder.store) throw new Error("Expected the passport store");

  return { queryClient, store: holder.store };
};

const sceneOf = (store: ReturnType<typeof usePassport>) =>
  store.state.status === "ready" ? store.state.scene : undefined;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  api.getPassport.mockReset().mockImplementation(() => Effect.succeed(structuredClone(THIN)));
});

afterEach(() => cleanup());

afterAll(() => api.dispose());

describe("usePassport", () => {
  it("keys the query by workspace and member and keeps it out of the persisted cache", async () => {
    const { queryClient, store } = mount();

    await vi.waitFor(() => expect(store.state.status).toBe("ready"));

    const query = queryClient
      .getQueryCache()
      .find({ queryKey: ["passport", "org-1", "member-1"], exact: true });

    expect(query?.meta).toEqual({ persist: false });
    expect(query?.options).toMatchObject({ staleTime: 600_000, refetchOnWindowFocus: false });
  });

  it("draws the scene once per payload, not once per refetch", async () => {
    const { queryClient, store } = mount();

    expect(store.state.status).toBe("loading");
    await vi.waitFor(() => expect(sceneOf(store)?.count).toBe(THIN.nodes.length));
    expect(toScene).toHaveBeenCalledTimes(1);

    const firstScene = sceneOf(store);
    await queryClient.refetchQueries({ queryKey: ["passport"] });
    await settle();

    expect(api.getPassport).toHaveBeenCalledTimes(2);
    expect(sceneOf(store)).toBe(firstScene);
    expect(toScene).toHaveBeenCalledTimes(1);

    api.getPassport.mockImplementation(() => Effect.fail(DB_FAILURE));
    await queryClient.refetchQueries({ queryKey: ["passport"] });
    await settle();

    expect(queryClient.getQueryState(["passport", "org-1", "member-1"])?.status).toBe("error");
    expect(sceneOf(store)).toBe(firstScene);
    expect(toScene).toHaveBeenCalledTimes(1);

    api.getPassport.mockImplementation(() => Effect.succeed(structuredClone(SMALL)));
    await queryClient.refetchQueries({ queryKey: ["passport"] });

    await vi.waitFor(() => expect(sceneOf(store)?.count).toBe(SMALL.nodes.length));
    expect(toScene).toHaveBeenCalledTimes(2);
  });

  it("reads an unavailable passport as a state without reporting an error", async () => {
    api.getPassport.mockImplementation(() => Effect.fail(UNAVAILABLE));

    const { queryClient, store } = mount();

    await vi.waitFor(() => expect(store.state.status).toBe("unavailable"));
    expect(api.getPassport).toHaveBeenCalledTimes(1);
    expect(reported).not.toHaveBeenCalled();
    expect(queryClient.getQueryState(["passport", "org-1", "member-1"])?.status).toBe("success");
    expect(toScene).not.toHaveBeenCalled();
  });

  it("retries a failed load twice, reports it once, and recovers on retry", async () => {
    api.getPassport.mockImplementation(() => Effect.fail(DB_FAILURE));

    const { store } = mount();

    await vi.waitFor(() => expect(store.state.status).toBe("error"));
    expect(api.getPassport).toHaveBeenCalledTimes(3);
    expect(reported).toHaveBeenCalledTimes(1);

    api.getPassport.mockImplementation(() => Effect.succeed(structuredClone(THIN)));
    store.retry();

    await vi.waitFor(() => expect(store.state.status).toBe("ready"));
  });
});
