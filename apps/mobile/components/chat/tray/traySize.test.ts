/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { formatTraySize } from "./traySize";

describe("formatTraySize", () => {
  it("labels sizes with the web's file size copy", () => {
    expect(formatTraySize(0)).toBe("0 B");
    expect(formatTraySize(512)).toBe("512 B");
    expect(formatTraySize(1536)).toBe("1.5 KB");
    expect(formatTraySize(5 * 1024 * 1024)).toBe("5 MB");
  });
});
