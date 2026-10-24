/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ProactiveReadGrants } from "./types";
import {
  connectionListItems,
  needsProactiveGrants,
  proactiveGrantsStatus,
  toolkitListItems,
} from "./agentConnectionItems";

const connection = (id: string, scope?: "member" | "workspace") => ({ id, toolkitSlug: id, scope });
const owned = (id: string) => ({ id, provider: "Github" as const });

const NO_GRANTS: ProactiveReadGrants = { rows: [], status: "ready" };

const base = {
  connections: [],
  owned: [],
  workspaceOwned: [],
  loadFailed: false,
  emptyTitle: null,
  footer: undefined,
  grants: NO_GRANTS,
};

describe("connectionListItems", () => {
  it("always ends the card with the add row and puts the footer after it", () => {
    const items = connectionListItems({ ...base, footer: "Shared with everyone" });

    expect(items).toEqual([
      { kind: "add", key: "add", edge: "only" },
      { kind: "footer", key: "footer", text: "Shared with everyone" },
    ]);
  });

  it("orders failure, empty note, connections, owned and workspace rows before the add row", () => {
    const items = connectionListItems({
      ...base,
      connections: [connection("slack")],
      owned: [owned("github")],
      workspaceOwned: [owned("linear")],
      loadFailed: true,
      emptyTitle: "Nothing connected",
    });

    expect(items.map((item) => item.key)).toEqual([
      "failed",
      "empty",
      "connection:slack",
      "owned:github",
      "workspace:linear",
      "add",
    ]);
    expect(items.map((item) => (item.kind === "footer" ? null : item.edge))).toEqual([
      "first",
      "middle",
      "middle",
      "middle",
      "middle",
      "last",
    ]);
  });
});

describe("proactive reads", () => {
  const reads = (grants: ProactiveReadGrants) =>
    connectionListItems({
      ...base,
      connections: [connection("gmail", "member"), connection("notion", "workspace")],
      owned: [owned("github")],
      workspaceOwned: [owned("linear")],
      grants,
    }).map((item) =>
      item.kind === "connection" || item.kind === "owned" ? [item.key, item.proactiveRead] : null,
    );

  it("keys personal apps by toolkit, owned integrations by provider, and skips workspace rows", () => {
    expect(
      reads({ rows: [{ source: "composio", key: "gmail", enabled: true }], status: "ready" }),
    ).toEqual([
      [
        "connection:gmail",
        { target: { source: "composio", key: "gmail" }, enabled: true, failed: false },
      ],
      ["connection:notion", undefined],
      [
        "owned:github",
        { target: { source: "integration", key: "github" }, enabled: false, failed: false },
      ],
      null,
      null,
    ]);
  });

  it("leaves the switch unknown while grants load and marks it failed on error", () => {
    const [loading] = reads({ rows: [], status: "loading" });
    const [failed] = reads({ rows: [], status: "failed" });

    expect(loading).toEqual([
      "connection:gmail",
      { target: { source: "composio", key: "gmail" }, enabled: undefined, failed: false },
    ]);
    expect(failed).toEqual([
      "connection:gmail",
      { target: { source: "composio", key: "gmail" }, enabled: false, failed: true },
    ]);
  });

  it("ignores a disabled grant or one from another source", () => {
    const [gmail] = reads({
      rows: [
        { source: "composio", key: "gmail", enabled: false },
        { source: "mcp", key: "gmail", enabled: true },
      ],
      status: "ready",
    });

    expect(gmail).toEqual([
      "connection:gmail",
      { target: { source: "composio", key: "gmail" }, enabled: false, failed: false },
    ]);
  });

  it("subscribes to grants only when a personal row is listed", () => {
    expect(
      needsProactiveGrants({ connections: [connection("notion", "workspace")], owned: [] }),
    ).toBe(false);
    expect(needsProactiveGrants({ connections: [connection("gmail")], owned: [] })).toBe(true);
    expect(needsProactiveGrants({ connections: [], owned: [owned("github")] })).toBe(true);
  });

  it("reads the grants status from the query state", () => {
    expect(proactiveGrantsStatus("unknown", 0)).toBe("loading");
    expect(proactiveGrantsStatus("unknown", 2)).toBe("ready");
    expect(proactiveGrantsStatus("complete", 0)).toBe("ready");
    expect(proactiveGrantsStatus("cached", 0)).toBe("ready");
    expect(proactiveGrantsStatus("error", 2)).toBe("failed");
  });
});

describe("toolkitListItems", () => {
  const toolkit = (slug: string) => ({ slug, name: slug });

  it("lists toolkits with card edges", () => {
    const items = toolkitListItems({
      toolkits: [toolkit("a"), toolkit("b")],
      failed: false,
      settled: true,
    });

    expect(items.map(({ key, edge }) => [key, edge])).toEqual([
      ["a", "first"],
      ["b", "last"],
    ]);
  });

  it("shows the no-results row only once a search settles empty", () => {
    expect(toolkitListItems({ toolkits: [], failed: false, settled: false })).toEqual([]);
    expect(toolkitListItems({ toolkits: [], failed: false, settled: true })).toEqual([
      { kind: "noResults", key: "noResults", edge: "only" },
    ]);
  });

  it("keeps the failure row above loaded toolkits", () => {
    expect(
      toolkitListItems({ toolkits: [toolkit("a")], failed: true, settled: false }).map(
        (item) => item.kind,
      ),
    ).toEqual(["failed", "toolkit"]);
  });
});
