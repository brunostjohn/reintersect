import { describe, expect, test } from "vitest";
import { generateHeading } from "#notifications/postActivitySummary";

describe("generateHeading", () => {
  test("should generate a heading for a single author", () => {
    const authors = [{ firstName: "John", id: "1" }];
    const heading = generateHeading(authors);
    expect(heading).toBe("John");
  });

  test("should generate a heading for a two authors", () => {
    const authors = [
      { firstName: "John", id: "1" },
      { firstName: "Jane", id: "2" },
    ];
    const heading = generateHeading(authors);
    expect(heading).toBe("John and Jane");
  });

  test("should generate a heading for a three authors", () => {
    const authors = [
      { firstName: "John", id: "1" },
      { firstName: "Jane", id: "2" },
      { firstName: "Jim", id: "3" },
    ];
    const heading = generateHeading(authors);
    expect(heading).toBe("John, Jane, and Jim");
  });

  test("should generate a heading for a four authors", () => {
    const authors = [
      { firstName: "John", id: "1" },
      { firstName: "Jane", id: "2" },
      { firstName: "Jim", id: "3" },
      { firstName: "Jill", id: "4" },
    ];
    const heading = generateHeading(authors);
    expect(heading).toBe("John, Jane, and 2 others");
  });
});
