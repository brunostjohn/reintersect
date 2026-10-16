import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, HashSet } from "effect";
import { evalMcpConnector } from "#evals/connectedTools/catalog";
import { loadConnectedToolsFixtures } from "#evals/connectedTools/fixtures";
import { isWebGold } from "#evals/connectedTools/metrics";

const FIXTURES = `${import.meta.dirname}/fixtures`;

const PRIVATE_PATTERNS = [
  /[\w.+-]+@[\w-]+\.[\w.-]+/,
  /https?:\/\//,
  /\bwww\./,
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i,
  /\b[A-Z]{2,6}-\d{2,}\b/,
  /\b\d{6,}\b/,
];

describe("connected tools eval fixtures", () => {
  it.effect("decodes every corpus and keeps real queries free of private details", () =>
    Effect.gen(function* () {
      const { real, synthetic } = yield* loadConnectedToolsFixtures(FIXTURES);

      const realText = Array.flatMap(real.queries, ({ useCase, knownFields }) => [
        useCase,
        knownFields ?? "",
      ]);
      const leaks = Array.filter(realText, (text) =>
        Array.some(PRIVATE_PATTERNS, (pattern) => pattern.test(text)),
      );

      expect(leaks).toEqual([]);
      expect(real.queries.length).toBeGreaterThan(150);
      expect(Array.filter(real.queries, ({ gold }) => isWebGold(gold)).length).toBeGreaterThan(0);
      expect(synthetic.queries.length).toBeGreaterThanOrEqual(150);
      expect(Array.dedupe(Array.map(real.queries, ({ id }) => id))).toHaveLength(
        real.queries.length,
      );
      expect(Array.dedupe(Array.map(synthetic.queries, ({ id }) => id))).toHaveLength(
        synthetic.queries.length,
      );
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("only asks for MCP gold keys the eval connector defines", () =>
    Effect.gen(function* () {
      const { synthetic, mcpConnector } = yield* loadConnectedToolsFixtures(FIXTURES);

      const connector = evalMcpConnector(mcpConnector);
      const keys = HashSet.fromIterable(
        Array.map(connector.tools, ({ name }) => `mcp_${connector.slug}__${name}`),
      );
      const unknown = Array.filter(
        Array.flatMap(synthetic.queries, ({ gold }) => gold),
        (slug) => slug.startsWith("mcp_") && !HashSet.has(keys, slug),
      );

      expect(unknown).toEqual([]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
