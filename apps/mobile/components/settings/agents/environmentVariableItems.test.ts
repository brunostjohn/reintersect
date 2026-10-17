/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { environmentVariableItems } from "./environmentVariableItems";

const variable = (id: string) => ({ id, key: id.toUpperCase() });

describe("environmentVariableItems", () => {
  it("renders nothing while the editor replaces the list", () => {
    expect(
      environmentVariableItems({
        shown: false,
        failed: false,
        variables: [variable("a")],
        canAdd: true,
      }),
    ).toEqual([]);
  });

  it("puts the failure first and the add row last", () => {
    const items = environmentVariableItems({
      shown: true,
      failed: true,
      variables: [variable("a"), variable("b")],
      canAdd: true,
    });

    expect(items.map(({ key, edge }) => [key, edge])).toEqual([
      ["failed", "first"],
      ["a", "middle"],
      ["b", "middle"],
      ["add", "last"],
    ]);
  });

  it("drops the add row at the limit so the last variable closes the card", () => {
    const items = environmentVariableItems({
      shown: true,
      failed: false,
      variables: [variable("a")],
      canAdd: false,
    });

    expect(items).toEqual([{ kind: "variable", key: "a", variable: variable("a"), edge: "only" }]);
  });
});
