import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ApiKeys from "$lib/components/ui/settings/parts/developer/ApiKeys.svelte";

const { MEMBER_ID, OTHER_MEMBER_ID, queryState, deleteApiKey, softDelete, updateApiKey, urlState } =
  vi.hoisted(() => ({
    MEMBER_ID: "cmao46f7y0000slj3wzgzqbb2",
    OTHER_MEMBER_ID: "cmao46f7y0001slj3wzgzqbb2",
    queryState: {
      current: [] as Array<Record<string, unknown>>,
      error: undefined as unknown,
      incompleteWithData: false,
      loading: false,
      refetch: vi.fn(),
    },
    deleteApiKey: vi.fn(),
    softDelete: vi.fn(),
    updateApiKey: vi.fn(),
    urlState: { status: undefined as string | undefined },
  }));

vi.mock("@reintersect/zero", () => ({
  mutators: { apiKey: { softDelete: {} } },
  queries: { developer: { apiKeys: vi.fn() } },
}));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: MEMBER_ID }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ isPending: false, mutate: softDelete }),
  useZeroQuery: () => queryState,
}));

vi.mock("$lib/authClient", () => ({
  auth: {
    apiKey: {
      create: vi.fn(),
      delete: deleteApiKey,
      update: updateApiKey,
    },
  },
}));

vi.mock("nuqs-svelte", () => ({
  parseAsString: {},
  parseAsStringLiteral: () => ({ withDefault: (value: string) => ({ fallback: value }) }),
  useQueryState: (key: string, parser?: { fallback?: string }) => {
    const store = $state({
      current: key === "status" ? (urlState.status ?? parser?.fallback ?? null) : null,
    });

    return store;
  },
}));

const scoped = (access: "read" | "readWrite") => JSON.stringify({ access, memberId: MEMBER_ID });

afterEach(() => {
  cleanup();
  queryState.current = [];
  queryState.error = undefined;
  queryState.loading = false;
  queryState.refetch.mockReset();
  deleteApiKey.mockReset();
  softDelete.mockReset();
  updateApiKey.mockReset();
  urlState.status = undefined;
});

describe("ApiKeys", () => {
  it("lists only keys scoped to the active member", () => {
    queryState.current = [
      { enabled: true, id: "current", metadata: scoped("read"), name: "Current workspace" },
      {
        enabled: true,
        id: "other",
        metadata: JSON.stringify({ access: "readWrite", memberId: OTHER_MEMBER_ID }),
        name: "Other workspace",
      },
    ];

    render(ApiKeys);

    expect(screen.getByText("Current workspace")).toBeDefined();
    expect(screen.queryByText("Other workspace")).toBeNull();
  });

  it("opens on live keys and keeps revoked and expired keys behind the filter", () => {
    queryState.current = [
      { enabled: true, id: "live", metadata: scoped("read"), name: "Live key" },
      { enabled: false, id: "revoked", metadata: scoped("read"), name: "Revoked key" },
      {
        enabled: true,
        expiresAt: "2020-01-01T00:00:00.000Z",
        id: "expired",
        metadata: scoped("read"),
        name: "Expired key",
      },
    ];

    render(ApiKeys);

    expect(screen.getByText("Live key")).toBeDefined();
    expect(screen.queryByText("Revoked key")).toBeNull();
    expect(screen.queryByText("Expired key")).toBeNull();
    expect(screen.getByRole("button", { name: "Filter: Active" })).toBeDefined();
  });

  it("revokes a live key through Better Auth and leaves synchronization to Zero", async () => {
    queryState.current = [
      { enabled: true, id: "current", metadata: scoped("read"), name: "Deployments" },
    ];
    updateApiKey.mockResolvedValue({ data: {}, error: null });

    render(ApiKeys);
    await fireEvent.click(screen.getByRole("button", { name: "Actions for Deployments" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Revoke key" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Revoke key" }));

    await vi.waitFor(() =>
      expect(updateApiKey).toHaveBeenCalledWith({ enabled: false, keyId: "current" }),
    );
    expect(softDelete).not.toHaveBeenCalled();
    expect(queryState.refetch).not.toHaveBeenCalled();
  });

  it("soft-deletes a revoked key through Zero and never calls Better Auth's delete", async () => {
    urlState.status = "all";
    queryState.current = [
      { enabled: false, id: "retired", metadata: scoped("read"), name: "Retired" },
    ];

    render(ApiKeys);
    await fireEvent.click(screen.getByRole("button", { name: "Actions for Retired" }));
    expect(screen.queryByRole("menuitem", { name: "Revoke key" })).toBeNull();
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Delete key" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Delete key" }));

    await vi.waitFor(() => expect(softDelete).toHaveBeenCalledWith({ id: "retired" }));
    expect(deleteApiKey).not.toHaveBeenCalled();
    expect(updateApiKey).not.toHaveBeenCalled();
  });

  it("keeps soft-deleted keys out of every filter", () => {
    urlState.status = "all";
    queryState.current = [
      { enabled: false, id: "revoked", metadata: scoped("read"), name: "Revoked key" },
      {
        deletedAt: "2026-10-12T09:00:00.000Z",
        enabled: false,
        id: "deleted",
        metadata: scoped("read"),
        name: "Deleted key",
      },
    ];

    render(ApiKeys);

    expect(screen.getByText("Revoked key")).toBeDefined();
    expect(screen.queryByText("Deleted key")).toBeNull();
  });

  it("shows the empty state when the member has no keys", () => {
    render(ApiKeys);

    expect(screen.getByText("No API keys yet")).toBeDefined();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
