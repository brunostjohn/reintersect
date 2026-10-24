import type { RunnableScope } from "./catalogTypes";
import { Array, Effect, Order, pipe } from "effect";
import { searchConnectorToolHits } from "./catalogIndex";
import { readOnlyAllows, runnableFilter } from "./searchQuery";

export const DID_YOU_MEAN_LIMIT = 3;

const KEYWORD_CANDIDATES = 20;

const SAME_TOOLKIT_BONUS = 0.15;

const MIN_SIMILARITY = 0.35;

const distanceRow =
  (target: string) => (previous: ReadonlyArray<number>, character: string, row: number) =>
    Array.reduce(
      Array.range(1, target.length),
      [row + 1] as ReadonlyArray<number>,
      (current, column) => [
        ...current,
        Math.min(
          previous[column] + 1,
          current[column - 1] + 1,
          previous[column - 1] + (target[column - 1] === character ? 0 : 1),
        ),
      ],
    );

export const editDistance = (source: string, target: string) => {
  if (source.length === 0 || target.length === 0) return Math.max(source.length, target.length);

  const last = Array.reduce(
    Array.fromIterable(source),
    Array.range(0, target.length) as ReadonlyArray<number>,
    distanceRow(target),
  );

  return last[target.length];
};

const prefixOf = (slug: string) => slug.toUpperCase().replace(/^MCP_/, "").split(/__|_/)[0];

export const slugSimilarity = (wanted: string, candidate: string) => {
  const left = wanted.toUpperCase();
  const right = candidate.toUpperCase();
  const longest = Math.max(left.length, right.length, 1);
  const bonus = prefixOf(left) === prefixOf(right) ? SAME_TOOLKIT_BONUS : 0;

  return 1 - editDistance(left, right) / longest + bonus;
};

export const nearestSlugs = (wanted: string, candidates: ReadonlyArray<string>) =>
  pipe(
    Array.dedupe(candidates),
    Array.filter((candidate) => candidate !== wanted),
    Array.map((candidate) => ({ candidate, score: slugSimilarity(wanted, candidate) })),
    Array.filter(({ score }) => score > MIN_SIMILARITY),
    Array.sort(
      Order.reverse(
        Order.mapInput(Order.number, (entry: { readonly score: number }) => entry.score),
      ),
    ),
    Array.take(DID_YOU_MEAN_LIMIT),
    Array.map(({ candidate }) => candidate),
  );

const slugWords = (slug: string) =>
  slug.replace(/^mcp_/, "").replaceAll(/[_-]+/g, " ").toLowerCase().trim();

export interface SuggestSlugsOptions {
  readonly scope: RunnableScope;
  readonly slug: string;
}

export const suggestRunnableSlugs = Effect.fn("connectedTools.catalog.suggest")(function* ({
  scope,
  slug,
}: SuggestSlugsOptions) {
  const [hits] = yield* searchConnectorToolHits([
    {
      q: slugWords(slug),
      filter: runnableFilter({ scope, toolkits: [] }),
      limit: KEYWORD_CANDIDATES,
      matchingStrategy: "last",
    },
  ]);
  const mcpSlugs = pipe(
    scope.mcp,
    Array.flatMap((connector) => connector.tools),
    Array.filter(readOnlyAllows(scope)),
    Array.map((tool) => tool.slug),
  );

  return nearestSlugs(slug, [...Array.map(hits ?? [], (hit) => hit.slug), ...mcpSlugs]);
});
