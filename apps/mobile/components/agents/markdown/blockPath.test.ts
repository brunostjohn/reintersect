/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { blockPath, listItemGroup, stepGroup } from "./blockPath";

describe("blockPath", () => {
  it("keeps the first block of each list item distinct", () => {
    const list = blockPath({ parent: "", group: "", index: 2 });
    const first = blockPath({ parent: list, group: listItemGroup(0), index: 0 });
    const second = blockPath({ parent: list, group: listItemGroup(1), index: 0 });

    expect(first).toBe("/2/i0:0");
    expect(second).toBe("/2/i1:0");
    expect(first).not.toBe(second);
  });

  it("separates steps from list items under the same parent", () => {
    expect(blockPath({ parent: "/0", group: stepGroup(1), index: 0 })).not.toBe(
      blockPath({ parent: "/0", group: listItemGroup(1), index: 0 }),
    );
  });
});
