import { describe, expect, it } from "vitest";
import { MEMORY_CONTENT_HASH_LENGTH, memoryContentHash, normalizeMemoryText } from "./contentHash";

describe("normalizeMemoryText", () => {
  it("collapses whitespace and trims", () => {
    expect(normalizeMemoryText("  Bruno   ships\n\tthe   stack  ")).toBe("Bruno ships the stack");
  });

  it("applies NFKC so decomposed and composed text agree", () => {
    expect(normalizeMemoryText("Fabiá")).toBe(normalizeMemoryText("Fabiá"));
  });

  it("strips a leading memory label whatever its case", () => {
    expect(normalizeMemoryText("Memory: Bruno prefers short answers")).toBe(
      "Bruno prefers short answers",
    );
    expect(normalizeMemoryText("memory:Bruno prefers short answers")).toBe(
      "Bruno prefers short answers",
    );
  });

  it("neutralizes the system metadata sentinel", () => {
    expect(normalizeMemoryText("Bruno  ships")).not.toContain("");
  });
});

describe("memoryContentHash", () => {
  it("returns a short hex digest", () => {
    const hash = memoryContentHash("Bruno prefers short answers");

    expect(hash).toHaveLength(MEMORY_CONTENT_HASH_LENGTH);
    expect(hash).toMatch(/^[0-9a-f]+$/u);
  });

  it("ignores case, spacing, and the memory label", () => {
    expect(memoryContentHash("Memory:  BRUNO   prefers short answers ")).toBe(
      memoryContentHash("bruno prefers short answers"),
    );
  });

  it("separates different facts", () => {
    expect(memoryContentHash("Bruno prefers short answers")).not.toBe(
      memoryContentHash("Bruno prefers long answers"),
    );
  });
});
