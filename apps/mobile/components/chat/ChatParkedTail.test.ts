/// <reference types="jest" />

import { parkedTailStart } from "./ChatParkedTail";

describe("parkedTailStart", () => {
  it("starts at the row that fills the height, counting from the end", () => {
    expect(parkedTailStart({ sizes: [40, 40, 40, 40, 40], height: 100 })).toBe(2);
  });

  it("stops at the first row whose size crosses the height", () => {
    expect(parkedTailStart({ sizes: [40, 300, 40], height: 100 })).toBe(1);
  });

  it("parks every row when they do not fill the height", () => {
    expect(parkedTailStart({ sizes: [40, 40], height: 100 })).toBe(0);
  });

  it("parks nothing without rows", () => {
    expect(parkedTailStart({ sizes: [], height: 100 })).toBe(0);
  });
});
