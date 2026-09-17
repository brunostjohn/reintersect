import { describe, expect, it } from "vitest";
import { profileFallbackSummary } from "./fallback";

const memory = (text: string) => ({ text });

describe("profileFallbackSummary", () => {
  it("heads a member summary with the first name", () => {
    const summary = profileFallbackSummary({
      scope: { kind: "member", displayName: "Bruno St John" },
      memories: [memory("Bruno runs the Reintersect monorepo.")],
    });

    expect(summary).toBe(
      ["Bruno: what's known so far", "- Bruno runs the Reintersect monorepo."].join("\n"),
    );
  });

  it("names a circle, a repository, and the workspace", () => {
    const headerFor = (kind: "circle" | "repository" | "workspace", displayName: string) =>
      profileFallbackSummary({ scope: { kind, displayName }, memories: [] });

    expect(headerFor("circle", "Design")).toBe("The Design circle: what's known so far");
    expect(headerFor("repository", "reintersect/reintersect")).toBe(
      "reintersect/reintersect: what's known so far",
    );
    expect(headerFor("workspace", "Reintersect")).toBe("This workspace: what's known so far");
  });

  it("keeps at most twelve bullets", () => {
    const summary = profileFallbackSummary({
      scope: { kind: "workspace", displayName: "Reintersect" },
      memories: Array.from({ length: 20 }, (_, index) => memory(`Fact ${index}.`)),
    });
    const lines = summary.split("\n");

    expect(lines).toHaveLength(13);
    expect(lines.at(-1)).toBe("- Fact 11.");
  });

  it("clips a long memory to two hundred characters", () => {
    const summary = profileFallbackSummary({
      scope: { kind: "workspace", displayName: "Reintersect" },
      memories: [memory("a".repeat(400))],
    });
    const [, bullet] = summary.split("\n");

    expect(bullet).toBe(`- ${"a".repeat(199)}…`);
    expect([...(bullet ?? "")]).toHaveLength(202);
  });

  it("leaves a short memory untouched", () => {
    const summary = profileFallbackSummary({
      scope: { kind: "workspace", displayName: "Reintersect" },
      memories: [memory("b".repeat(200))],
    });

    expect(summary.split("\n")[1]).toBe(`- ${"b".repeat(200)}`);
  });
});
