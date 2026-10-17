/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { mcpConnectionItems } from "./mcpConnectionItems";

const label = "Connected clients";
const connection = (clientId: string) => ({ clientId, name: clientId });

describe("mcpConnectionItems", () => {
  it("shows nothing while the connections load", () => {
    expect(mcpConnectionItems({ label, pending: true, failed: false, connections: [] })).toEqual(
      [],
    );
  });

  it("shows the label and an empty row once there are no connections", () => {
    expect(
      mcpConnectionItems({ label, pending: false, failed: false, connections: [] }).map(
        (item) => item.key,
      ),
    ).toEqual(["clients:header", "clients:empty"]);
  });

  it("shows the failure above any connections it still has", () => {
    const items = mcpConnectionItems({
      label,
      pending: false,
      failed: true,
      connections: [connection("a")],
    });

    expect(items.map((item) => item.key)).toEqual([
      "clients:header",
      "clients:failed",
      "clients:a",
    ]);
  });

  it("gives the connection rows card edges", () => {
    const items = mcpConnectionItems({
      label,
      pending: false,
      failed: false,
      connections: [connection("a"), connection("b"), connection("c")],
    });

    expect(items.flatMap((item) => (item.kind === "row" ? [item.edge] : []))).toEqual([
      "first",
      "middle",
      "last",
    ]);
  });
});
