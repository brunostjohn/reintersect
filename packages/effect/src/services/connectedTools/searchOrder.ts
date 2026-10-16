import type { ConnectorToolHit } from "./catalogIndex";
import type { ConnectorSearchQuery } from "./searchRank";
import { Array, HashSet, Option, Order } from "effect";
import { actionBoostOf } from "./searchAction";
import { hintedToolkits, namesToolkit, WEB_SEARCH_TOOLKIT, type WebPin } from "./searchIntent";

export const scoreOf = (hit: ConnectorToolHit) => hit._rankingScore ?? 0;

export const namedBy = (query: ConnectorSearchQuery) => (hit: ConnectorToolHit) =>
  namesToolkit({
    text: query.use_case,
    toolkit: hit.toolkit,
    name: Option.some(hit.toolkitName),
  }) || Array.contains(hintedToolkits(query.known_fields ?? ""), hit.toolkit);

const byAlignedScore = (query: ConnectorSearchQuery) =>
  Order.reverse(
    Order.mapInput(
      Order.number,
      (hit: ConnectorToolHit) => scoreOf(hit) + actionBoostOf({ useCase: query.use_case, hit }),
    ),
  );

interface OrderHitsOptions {
  readonly query: ConnectorSearchQuery;
  readonly hits: ReadonlyArray<ConnectorToolHit>;
  readonly pin: Option.Option<WebPin>;
  readonly pinned: ReadonlyArray<ConnectorToolHit>;
}

export const orderHits = ({ query, hits, pin, pinned }: OrderHitsOptions) => {
  const named = namedBy(query);
  const aligned = byAlignedScore(query);
  const unique = Array.dedupeWith(hits, (left, right) => left.slug === right.slug);
  const explicitWeb = Option.exists(pin, (value) => value.explicit);
  const [others, preferred] = Array.partition(unique, (hit) =>
    explicitWeb ? hit.toolkit === WEB_SEARCH_TOOLKIT : named(hit),
  );
  const boosted = [...Array.sort(preferred, aligned), ...Array.sort(others, aligned)];
  const pins = Option.match(pin, {
    onNone: () => Array.empty<ConnectorToolHit>(),
    onSome: ({ slugs }) =>
      Array.filterMap(slugs, (slug) => Array.findFirst(pinned, (hit) => hit.slug === slug)),
  });
  const pinSlugs = HashSet.fromIterable(Array.map(pins, (hit) => hit.slug));
  const rest = Array.filter(boosted, (hit) => !HashSet.has(pinSlugs, hit.slug));
  const position = explicitWeb || preferred.length === 0 ? 0 : 1;

  return [...Array.take(rest, position), ...pins, ...Array.drop(rest, position)];
};
