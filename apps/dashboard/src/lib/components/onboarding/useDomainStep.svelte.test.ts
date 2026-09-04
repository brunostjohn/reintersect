import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDomainStep } from "./useDomainStep.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  email: undefined as string | undefined,
  org: undefined as { name: string; emailDomain: string | null } | undefined,
  preview: undefined as { domain: string; claimable: boolean; reason: string | null } | undefined,
  fetching: false,
  previewErrored: false,
  refetch: vi.fn(),
  pending: false,
  claimError: undefined as
    | { _tag: string; failure?: { _tag: string; reason?: string } }
    | undefined,
}));

vi.mock("@reintersect/zero", () => ({
  queries: { orgs: { current: vi.fn() } },
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return mocks.org;
    },
    complete: true,
    loading: false,
  }),
}));

vi.mock("$lib/components/authQuery", () => ({
  createAuthQuery: () => ({
    get data() {
      return mocks.email === undefined ? undefined : { _tag: "Full", user: { email: mocks.email } };
    },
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
  createQuery: () => ({
    get data() {
      return mocks.preview;
    },
    get isFetching() {
      return mocks.fetching;
    },
    get isError() {
      return mocks.previewErrored;
    },
    refetch: mocks.refetch,
  }),
  createMutation: (options: () => { onSuccess?: () => void }) => ({
    get isPending() {
      return mocks.pending;
    },
    error: null,
    mutate: (
      _variables: unknown,
      callbacks?: { onSuccess?: () => void; onError?: (error: unknown) => void },
    ) => {
      if (mocks.claimError) {
        callbacks?.onError?.(mocks.claimError);
        return;
      }

      options().onSuccess?.();
      callbacks?.onSuccess?.();
    },
  }),
}));

const createStep = () => {
  const captured: { store?: ReturnType<typeof useDomainStep> } = {};
  const cleanup = $effect.root(() => {
    captured.store = useDomainStep();
  });

  flushSync();
  const { store } = captured;
  if (!store) throw new Error("Expected a domain step store");

  return { cleanup, store };
};

beforeEach(() => {
  mocks.email = "Ada@Acme.com";
  mocks.org = { name: "Acme", emailDomain: null };
  mocks.preview = { domain: "acme.com", claimable: true, reason: null };
  mocks.fetching = false;
  mocks.previewErrored = false;
  mocks.refetch.mockClear();
  mocks.pending = false;
  mocks.claimError = undefined;
});

describe("useDomainStep", () => {
  it("derives the domain from the signed in email", () => {
    const { cleanup, store } = createStep();

    expect(store.domain).toBe("acme.com");
    expect(store.workspace).toBe("Acme");

    cleanup();
  });

  it("reports a public email service as unclaimable with its reason", () => {
    mocks.email = "ada@gmail.com";
    mocks.preview = { domain: "gmail.com", claimable: false, reason: "public" };

    const { cleanup, store } = createStep();

    expect(store.claimable).toBe(false);
    expect(store.reason).toBe("public");

    cleanup();
  });

  it("flags a preview that failed and keeps the claim shut", () => {
    mocks.preview = undefined;
    mocks.previewErrored = true;

    const { cleanup, store } = createStep();

    expect(store.previewFailed).toBe(true);
    expect(store.claimable).toBe(false);
    expect(store.reason).toBeNull();

    cleanup();
  });

  it("leaves the flag down on a good preview and refetches on retry", () => {
    const { cleanup, store } = createStep();

    expect(store.previewFailed).toBe(false);

    store.retryPreview();

    expect(mocks.refetch).toHaveBeenCalledOnce();

    cleanup();
  });

  it("marks the domain claimed once the claim succeeds", () => {
    const { cleanup, store } = createStep();

    expect(store.claimed).toBe(false);

    store.claim();
    flushSync();

    expect(store.claimed).toBe(true);
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_domain_claimed", {
      auto_join: true,
    });

    cleanup();
  });

  it("reports the claim without an automatic join when the toggle is off", () => {
    const { cleanup, store } = createStep();

    store.autoJoin = false;
    store.claim();
    flushSync();

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_domain_claimed", {
      auto_join: false,
    });

    cleanup();
  });

  it("reports why a claim was turned down", () => {
    mocks.claimError = {
      _tag: "EffectQueryFailure",
      failure: { _tag: "DomainNotClaimable", reason: "public" },
    };

    const { cleanup, store } = createStep();

    store.claim();
    flushSync();

    expect(store.claimed).toBe(false);
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_domain_claim_failed", {
      reason: "public",
    });

    cleanup();
  });

  it("reports a domain another workspace already holds", () => {
    mocks.claimError = {
      _tag: "EffectQueryFailure",
      failure: { _tag: "DomainAlreadyClaimed" },
    };

    const { cleanup, store } = createStep();

    store.claim();
    flushSync();

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_domain_claim_failed", {
      reason: "claimed",
    });

    cleanup();
  });

  it("reports an unexpected claim failure as unknown", () => {
    mocks.claimError = { _tag: "EffectQueryDefect" };

    const { cleanup, store } = createStep();

    store.claim();
    flushSync();

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("onboarding_domain_claim_failed", {
      reason: "unknown",
    });

    cleanup();
  });
});
