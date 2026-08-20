import type { Connection } from "@reintersect/backend/schema";
import { QueryClient } from "@tanstack/svelte-query";
import { describe, expect, it } from "vitest";
import { dropConnection, patchConnectionStatus, seedConnection } from "./connectionsCache";

const LIST_KEY = ["connections", "list", "member_1"];

const connection = (overrides: Partial<Connection> = {}): Connection => ({
  id: "acc_slack",
  toolkitSlug: "slack",
  toolkitName: "Slack",
  status: "ACTIVE",
  statusReason: null,
  isDisabled: false,
  createdAt: "2026-08-01T00:00:00.000Z",
  ...overrides,
});

const read = (queryClient: QueryClient) =>
  queryClient.getQueryData<readonly Connection[]>(LIST_KEY) ?? [];

describe("seedConnection", () => {
  it("seeds a pending row into an empty cache", () => {
    const queryClient = new QueryClient();

    seedConnection(queryClient, LIST_KEY, {
      connectedAccountId: "acc_new",
      toolkitSlug: "notion",
      toolkitName: "Notion",
      status: "INITIATED",
    });

    expect(read(queryClient)).toMatchObject([
      { id: "acc_new", toolkitSlug: "notion", toolkitName: "Notion", status: "INITIATED" },
    ]);
  });

  it("leaves the cache untouched when the account is already listed", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(LIST_KEY, [connection({ id: "acc_new", status: "ACTIVE" })]);

    seedConnection(queryClient, LIST_KEY, {
      connectedAccountId: "acc_new",
      toolkitSlug: "notion",
      toolkitName: "Notion",
      status: "INITIATED",
    });

    expect(read(queryClient)).toMatchObject([{ id: "acc_new", status: "ACTIVE" }]);
  });

  it("appends alongside existing connections", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(LIST_KEY, [connection()]);

    seedConnection(queryClient, LIST_KEY, {
      connectedAccountId: "acc_new",
      toolkitSlug: "notion",
      toolkitName: "Notion",
      status: "INITIATED",
    });

    expect(read(queryClient).map(({ id }) => id)).toStrictEqual(["acc_slack", "acc_new"]);
  });
});

describe("patchConnectionStatus", () => {
  it("promotes only the settled account", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(LIST_KEY, [
      connection({ id: "acc_a", status: "INITIATED" }),
      connection({ id: "acc_b", status: "INITIATED" }),
    ]);

    patchConnectionStatus(queryClient, LIST_KEY, "acc_a", "ACTIVE");

    expect(read(queryClient).map(({ id, status }) => [id, status])).toStrictEqual([
      ["acc_a", "ACTIVE"],
      ["acc_b", "INITIATED"],
    ]);
  });

  it("is inert for an account that is not cached", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(LIST_KEY, [connection({ id: "acc_a", status: "INITIATED" })]);

    patchConnectionStatus(queryClient, LIST_KEY, "acc_missing", "ACTIVE");

    expect(read(queryClient)).toMatchObject([{ id: "acc_a", status: "INITIATED" }]);
  });
});

describe("dropConnection", () => {
  it("removes the named account and keeps the rest", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(LIST_KEY, [connection({ id: "acc_a" }), connection({ id: "acc_b" })]);

    dropConnection(queryClient, LIST_KEY, "acc_a");

    expect(read(queryClient).map(({ id }) => id)).toStrictEqual(["acc_b"]);
  });

  it("is inert on an unseeded cache", () => {
    const queryClient = new QueryClient();

    dropConnection(queryClient, LIST_KEY, "acc_a");

    expect(read(queryClient)).toStrictEqual([]);
  });
});
