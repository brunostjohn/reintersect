import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ApiKeys from "$lib/components/ui/settings/parts/developer/ApiKeys.svelte";

const { MEMBER_ID, OTHER_MEMBER_ID, queryState, updateApiKey } = vi.hoisted(() => ({
  MEMBER_ID: "cmao46f7y0000slj3wzgzqbb2",
  OTHER_MEMBER_ID: "cmao46f7y0001slj3wzgzqbb2",
  queryState: {
    current: [] as Array<Record<string, unknown>>,
    error: undefined as unknown,
    incompleteWithData: false,
    loading: false,
    refetch: vi.fn(),
  },
  updateApiKey: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  queries: { developer: { apiKeys: vi.fn() } },
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: MEMBER_ID }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => queryState,
}));

vi.mock("$lib/authClient", () => ({
  auth: {
    apiKey: {
      create: vi.fn(),
      update: updateApiKey,
    },
  },
}));

afterEach(() => {
  cleanup();
  queryState.current = [];
  queryState.error = undefined;
  queryState.incompleteWithData = false;
  queryState.loading = false;
  queryState.refetch.mockReset();
  updateApiKey.mockReset();
});

describe("ApiKeys", () => {
  it("lists only keys scoped to the active member", () => {
    queryState.current = [
      {
        enabled: true,
        id: "current",
        metadata: JSON.stringify({ access: "read", memberId: MEMBER_ID }),
        name: "Current workspace",
        prefix: "rei_",
      },
      {
        enabled: true,
        id: "other",
        metadata: JSON.stringify({ access: "readWrite", memberId: OTHER_MEMBER_ID }),
        name: "Other workspace",
        prefix: "rei_",
      },
    ];

    render(ApiKeys);

    expect(screen.getByText("Current workspace")).toBeDefined();
    expect(screen.queryByText("Other workspace")).toBeNull();
  });

  it("revokes through Better Auth and leaves synchronization to Zero", async () => {
    queryState.current = [
      {
        enabled: true,
        id: "current",
        metadata: JSON.stringify({ access: "read", memberId: MEMBER_ID }),
        name: "Deployments",
        prefix: "rei_",
      },
    ];
    updateApiKey.mockResolvedValue({ data: {}, error: null });

    render(ApiKeys);
    await fireEvent.click(screen.getByRole("button", { name: "Revoke Deployments" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Revoke key" }));

    await vi.waitFor(() =>
      expect(updateApiKey).toHaveBeenCalledWith({ enabled: false, keyId: "current" }),
    );
    expect(queryState.refetch).not.toHaveBeenCalled();
  });
});
