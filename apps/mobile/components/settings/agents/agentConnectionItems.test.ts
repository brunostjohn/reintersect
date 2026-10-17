/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { connectionListItems, toolkitListItems } from "./agentConnectionItems";

const connection = (id: string) => ({ id, toolkitSlug: id });
const owned = (id: string) => ({ id, provider: "Github" });

describe("connectionListItems", () => {
  it("always ends the card with the add row and puts the footer after it", () => {
    const items = connectionListItems({
      connections: [],
      owned: [],
      workspaceOwned: [],
      loadFailed: false,
      emptyTitle: null,
      footer: "Shared with everyone",
    });

    expect(items).toEqual([
      { kind: "add", key: "add", edge: "only" },
      { kind: "footer", key: "footer", text: "Shared with everyone" },
    ]);
  });

  it("orders failure, empty note, connections, owned and workspace rows before the add row", () => {
    const items = connectionListItems({
      connections: [connection("slack")],
      owned: [owned("github")],
      workspaceOwned: [owned("linear")],
      loadFailed: true,
      emptyTitle: "Nothing connected",
      footer: undefined,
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
