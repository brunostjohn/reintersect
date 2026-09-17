import { describe, expect, it } from "@effect/vitest";
import { resolveEntityAliases } from "./aliases";

const resolve = (
  aliases: ReadonlyArray<string>,
  overrides: Partial<Parameters<typeof resolveEntityAliases>[0]> = {},
) =>
  resolveEntityAliases({
    aliases,
    canonicalNormalized: "ines",
    path: ["memories", 0, "entities", 0],
    scopeKind: "member",
    sourceHaystack: "My partner Ines starts at Farfetch on 1 October, so Ines is busy.",
    ...overrides,
  });

describe("resolveEntityAliases", () => {
  it("keeps an alias the messages actually contain and drops one they do not", () => {
    const { aliases, issues } = resolve(["my partner", "Inês", "the wife"]);

    expect(aliases).toStrictEqual([{ alias: "my partner", normalized: "my partner" }]);
    expect(issues.map(({ code, path }) => [code, path])).toStrictEqual([
      ["alias_not_in_text", ["memories", 0, "entities", 0, "aliases", 1]],
      ["alias_not_in_text", ["memories", 0, "entities", 0, "aliases", 2]],
    ]);
  });

  it("never keeps the canonical name or an empty alias", () => {
    expect(resolve(["Ines", "  ", "ines"]).aliases).toStrictEqual([]);
  });

  it("drops a pronoun on its own even when the messages contain it", () => {
    const { aliases, issues } = resolve(["She", "me", "my partner"]);

    expect(aliases).toStrictEqual([{ alias: "my partner", normalized: "my partner" }]);
    expect(issues.map(({ code }) => code)).toStrictEqual(["alias_pronoun", "alias_pronoun"]);
  });

  it("drops a possessive alias outside a member scope", () => {
    expect(resolve(["my partner"], { scopeKind: "circle" }).aliases).toStrictEqual([]);
    expect(resolve(["my partner"], { scopeKind: "member" }).aliases).toStrictEqual([
      { alias: "my partner", normalized: "my partner" },
    ]);
  });

  it("folds accents when it looks for the alias in the messages", () => {
    expect(
      resolve(["Inês"], {
        sourceHaystack: "Inês starts at Farfetch.",
        canonicalNormalized: "ines silva",
      }).aliases,
    ).toStrictEqual([{ alias: "Inês", normalized: "ines" }]);
  });

  it("dedupes and caps at four", () => {
    const { aliases } = resolve(
      ["my partner", "my partner", "Ines", "Farfetch", "October", "busy", "starts"],
      {
        canonicalNormalized: "somebody else",
      },
    );

    expect(aliases).toHaveLength(4);
  });
});
