import type { ContentMatch, NodeType } from "@tiptap/pm/model";
import { Array, HashSet, pipe } from "effect";
import { BLOCK_UI_LIMITS } from "#isomorphic/blockUi/limits.ts";
import {
  BLOCK_UI_AUDIENCE_NODES,
  BLOCK_UI_AUDIENCE_SLOT,
  BLOCK_UI_ROOT,
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_UNSUPPORTED_INLINE,
} from "#isomorphic/blockUi/names.ts";
import { blockUiSchema } from "#isomorphic/blockUi/schema.ts";

export interface CatalogEdge {
  readonly type: NodeType;
  readonly next: ContentMatch;
}

export interface ChildLimit {
  readonly child: string;
  readonly min: number;
  readonly max: number;
}

export const MAX_DEPTH = BLOCK_UI_LIMITS.depth - 1;

export const NEVER_GENERATED = HashSet.make(
  BLOCK_UI_ROOT,
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_UNSUPPORTED_INLINE,
);

export const CHILD_LIMITS: { readonly [parent: string]: ChildLimit } = {
  uiActions: { child: "uiButton", min: 0, max: BLOCK_UI_LIMITS.buttonsPerActions },
  uiRow: { child: "uiButton", min: 0, max: BLOCK_UI_LIMITS.buttonsPerRow },
  uiMenu: { child: "uiMenuItem", min: 0, max: BLOCK_UI_LIMITS.menuItems },
  uiChoiceGroup: { child: "uiChoice", min: 0, max: BLOCK_UI_LIMITS.choices },
  uiColumns: {
    child: "uiColumn",
    min: BLOCK_UI_LIMITS.columnsMin,
    max: BLOCK_UI_LIMITS.columnsMax,
  },
  uiTabs: { child: "uiTab", min: BLOCK_UI_LIMITS.tabsMin, max: BLOCK_UI_LIMITS.tabsMax },
  uiMetrics: { child: "uiMetric", min: 1, max: BLOCK_UI_LIMITS.metricsPerGroup },
  uiMetaList: { child: "uiMetaItem", min: 1, max: BLOCK_UI_LIMITS.metaItems },
};

const FIXPOINT_ROUNDS = 64;

export const edgesOf = (match: ContentMatch): ReadonlyArray<CatalogEdge> =>
  match.edgeCount === 0 ? [] : Array.makeBy(match.edgeCount, (index) => match.edge(index));

const statesFrom = (start: ContentMatch): ReadonlyArray<ContentMatch> => {
  const visit = (
    seen: ReadonlyArray<ContentMatch>,
    match: ContentMatch,
  ): ReadonlyArray<ContentMatch> =>
    seen.includes(match)
      ? seen
      : Array.reduce<CatalogEdge, ReadonlyArray<ContentMatch>>(
          edgesOf(match),
          [...seen, match],
          (found, edge) => visit(found, edge.next),
        );

  return visit([], start);
};

type Combine = (edgeValue: number, rest: number) => number;

interface PathOptions {
  readonly start: ContentMatch;
  readonly edgeValue: (type: NodeType) => number;
  readonly combine: Combine;
}

const pathValues = ({ start, edgeValue, combine }: PathOptions) => {
  const states = statesFrom(start);
  const relax = (values: ReadonlyMap<ContentMatch, number>) =>
    new Map(
      Array.map(
        states,
        (state) =>
          [
            state,
            state.validEnd
              ? 0
              : Math.min(
                  ...Array.map(edgesOf(state), (edge) =>
                    combine(
                      edgeValue(edge.type),
                      values.get(edge.next) ?? Number.POSITIVE_INFINITY,
                    ),
                  ),
                  Number.POSITIVE_INFINITY,
                ),
          ] as const,
      ),
    );

  return Array.reduce(
    Array.range(1, states.length + 1),
    new Map<ContentMatch, number>(),
    (values) => relax(values),
  );
};

const nodeTypes = () => Object.values(blockUiSchema().nodes);

interface TypeMetricOptions {
  readonly leaf: number;
  readonly text: number;
  readonly wrap: (rest: number) => number;
  readonly edge: (child: number, type: NodeType) => number;
  readonly combine: Combine;
}

const sameMetric = (left: ReadonlyMap<NodeType, number>, right: ReadonlyMap<NodeType, number>) =>
  left.size === right.size &&
  Array.every(Array.fromIterable(left), ([type, value]) => right.get(type) === value);

const typeMetric = ({ leaf, text, wrap, edge, combine }: TypeMetricOptions) => {
  const round = (metric: ReadonlyMap<NodeType, number>) =>
    new Map(
      Array.map(nodeTypes(), (type) => {
        if (type.isText) return [type, text] as const;
        if (type.isLeaf) return [type, leaf] as const;

        const values = pathValues({
          start: type.contentMatch,
          edgeValue: (child) => edge(metric.get(child) ?? Number.POSITIVE_INFINITY, child),
          combine,
        });

        return [type, wrap(values.get(type.contentMatch) ?? Number.POSITIVE_INFINITY)] as const;
      }),
    );
  const settle = (
    metric: ReadonlyMap<NodeType, number>,
    rounds: number,
  ): ReadonlyMap<NodeType, number> => {
    const next = round(metric);

    return rounds >= FIXPOINT_ROUNDS || sameMetric(next, metric) ? next : settle(next, rounds + 1);
  };

  return settle(new Map(), 1);
};

interface Metrics {
  readonly nodes: ReadonlyMap<NodeType, number>;
  readonly levels: ReadonlyMap<NodeType, number>;
}

const computeMetrics = (): Metrics => ({
  nodes: typeMetric({
    leaf: 1,
    text: 0,
    wrap: (rest) => 1 + rest,
    edge: (child) => child,
    combine: (edge, rest) => edge + rest,
  }),
  levels: typeMetric({
    leaf: 0,
    text: 0,
    wrap: (rest) => rest,
    edge: (child, type) => (type.isText ? 0 : 1 + child),
    combine: (edge, rest) => Math.max(edge, rest),
  }),
});

interface MetricsCache {
  value?: Metrics;
}

const cache: MetricsCache = {};

const metrics = () => (cache.value ??= computeMetrics());

export const reachableTypes = (type: NodeType) =>
  Array.dedupe(
    Array.flatMap(statesFrom(type.contentMatch), (state) =>
      Array.map(edgesOf(state), (edge) => edge.type),
    ),
  );

export const minNodes = (type: NodeType) => metrics().nodes.get(type) ?? 1;

export const levelsBelow = (type: NodeType) => metrics().levels.get(type) ?? 0;

const completions = new Map<ContentMatch, number>();

export const completionCost = (match: ContentMatch) => {
  const cached = completions.get(match);

  if (cached !== undefined) return cached;

  const cost =
    pathValues({ start: match, edgeValue: minNodes, combine: (edge, rest) => edge + rest }).get(
      match,
    ) ?? 0;

  completions.set(match, cost);

  return cost;
};

export const nodeType = (name: string) => blockUiSchema().nodes[name];

const AUDIENCE_TYPES = HashSet.fromIterable<string>(BLOCK_UI_AUDIENCE_NODES);

export const slotInnerTypes = (match: ContentMatch) =>
  pipe(
    edgesOf(match),
    Array.map(({ type }) => type),
    Array.filter((type) => HashSet.has(AUDIENCE_TYPES, type.name)),
  );

export const isAudienceSlot = (type: NodeType) => type.name === BLOCK_UI_AUDIENCE_SLOT;
