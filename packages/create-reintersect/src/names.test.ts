import { describe, expect, it } from "@effect/vitest";
import { Either } from "effect";
import { CreateNameInvalidError } from "./errors";
import { projectNameOf } from "./names";

describe("projectNameOf", () => {
  it("derives the package name, slug and title", () => {
    expect(projectNameOf("launch-tasks")).toEqual(
      Either.right({ packageName: "launch-tasks", slug: "launch-tasks", title: "Launch Tasks" }),
    );
  });

  it("normalizes case and spaces", () => {
    expect(projectNameOf("  Launch Tasks ")).toEqual(
      Either.right({ packageName: "launch-tasks", slug: "launch-tasks", title: "Launch Tasks" }),
    );
  });

  it("allows names that only mention Reintersect", () => {
    expect(Either.isRight(projectNameOf("my-reintersect-app"))).toBe(true);
  });

  it("turns dots and underscores into slug dashes and caps the slug at 32 characters", () => {
    const name = Either.getOrThrow(projectNameOf("acme.release_gate-for-the-whole-platform-team"));

    expect(name.slug).toBe("acme-release-gate-for-the-whole");
    expect(name.title).toBe("Acme Release Gate For The Whole Platform Team");
  });

  it.each([
    ["", "Type a name for your app."],
    ["-tasks", "Use lowercase letters"],
    ["tasks!", "Use lowercase letters"],
    ["a1", "Use at least 3 letters or digits."],
    ["reintersect-linear", "Reintersect keeps this name for itself."],
    ["support", "Reintersect keeps this name for itself."],
    ["login", "Reintersect keeps this name for itself."],
    ["Re.Intersect Tasks", "Reintersect keeps this name for itself."],
  ])("rejects %j", (input, reason) => {
    const failure = Either.flip(projectNameOf(input)).pipe(Either.getOrThrow);

    expect(failure).toBeInstanceOf(CreateNameInvalidError);
    expect(failure.reason).toContain(reason);
  });
});
