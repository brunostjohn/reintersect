import type {
  ChannelFeatures,
  GraphEdge,
  Neighbor,
  NeighborLists,
  SimilarityGraph,
} from "./types.ts";
import { Array, Number, Order, pipe } from "effect";
import { categoryLinks } from "./categories.ts";
import { CATEGORY_EDGE_WEIGHT } from "./constants.ts";

const SMALL_CHANNEL_MEMBERS = 1;

const LARGE_CHANNEL_MEMBERS = 8;

const SMALL_CHANNEL_TEXT_SHARE = 0.9;

const LARGE_CHANNEL_TEXT_SHARE = 0.5;

const MIN_EDGE_WEIGHT = 0.05;

const EDGE_ORDER = Order.combine(
  Order.mapInput(Order.number, (edge: GraphEdge) => edge.source),
  Order.mapInput(Order.number, (edge: GraphEdge) => edge.target),
);

const outranks = (candidate: Neighbor, incumbent: Neighbor) =>
  candidate.weight > incumbent.weight ||
  (candidate.weight === incumbent.weight && candidate.index < incumbent.index);

export const neighborRanking = (k: number) => {
  const kept: Neighbor[] = [];

  const offer = (index: number, weight: number) => {
    if (k < 1 || weight <= 0) return;
    if (kept.length >= k && weight < kept[k - 1].weight) return;

    const candidate = { index, weight };

    if (kept.length >= k && !outranks(candidate, kept[k - 1])) return;

    const slot = kept.findIndex((incumbent) => outranks(candidate, incumbent));

    kept.splice(slot === -1 ? kept.length : slot, 0, candidate);
    kept.splice(k);
  };

  return { offer, ranked: () => Array.copy(kept) };
};

export const neighborListsByChannel = (
  size: number,
  lists: ReadonlyMap<number, ReadonlyArray<Neighbor>>,
) => globalThis.Array.from({ length: size }, (_, index) => lists.get(index) ?? []);

export interface AverageNeighborListsOptions {
  readonly size: number;
  readonly views: Array.NonEmptyReadonlyArray<NeighborLists>;
  readonly k: number;
}

export const averageNeighborLists = ({ size, views, k }: AverageNeighborListsOptions) =>
  globalThis.Array.from({ length: size }, (_, node) => {
    const totals = Array.reduce(views, new Map<number, number>(), (sums, lists) => {
      for (const { index, weight } of lists[node]) {
        sums.set(index, (sums.get(index) ?? 0) + weight);
      }

      return sums;
    });
    const ranking = neighborRanking(k);

    for (const [index, total] of totals) ranking.offer(index, total / views.length);

    return ranking.ranked();
  });

export const countTerms = (terms: Iterable<string>) =>
  Array.reduce(terms, new Map<string, number>(), (counts, term) =>
    counts.set(term, (counts.get(term) ?? 0) + 1),
  );

export const documentFrequencies = (documents: ReadonlyArray<Iterable<string>>) =>
  countTerms(Array.flatMap(documents, (terms) => Array.fromIterable(new Set(terms))));

export interface SparseCosineOptions {
  readonly size: number;
  readonly indexes: ReadonlyArray<number>;
  readonly vectors: ReadonlyArray<ReadonlyMap<string, number>>;
  readonly k: number;
}

interface SparseEntry {
  readonly term: string;
  readonly weight: number;
}

interface Posting {
  readonly position: number;
  readonly weight: number;
}

const unitEntries = (vector: ReadonlyMap<string, number>) => {
  const positive = Array.filter(Array.fromIterable(vector), ([, weight]) => weight > 0);
  const norm = Math.hypot(...Array.map(positive, ([, weight]) => weight));

  return Array.map(positive, ([term, weight]): SparseEntry => ({ term, weight: weight / norm }));
};

const postingsByTerm = (units: ReadonlyArray<ReadonlyArray<SparseEntry>>) => {
  const postings = new Map<string, Posting[]>();

  units.forEach((unit, position) => {
    for (const { term, weight } of unit) {
      const existing = postings.get(term);

      if (existing) existing.push({ position, weight });
      else postings.set(term, [{ position, weight }]);
    }
  });

  return postings;
};

export const sparseCosineNeighbors = (options: SparseCosineOptions) => {
  const { size, indexes, vectors, k } = options;
  const units = Array.map(vectors, unitEntries);
  const postings = postingsByTerm(units);
  const scores = new Float64Array(units.length);

  const accumulateScores = (unit: ReadonlyArray<SparseEntry>, position: number) => {
    const touched: number[] = [];

    for (const { term, weight } of unit) {
      for (const posting of postings.get(term) ?? []) {
        if (posting.position === position) continue;
        if (scores[posting.position] === 0) touched.push(posting.position);

        scores[posting.position] += weight * posting.weight;
      }
    }

    return touched;
  };

  const lists = Array.map(units, (unit, position) => {
    const ranking = neighborRanking(k);

    for (const other of accumulateScores(unit, position)) {
      ranking.offer(indexes[other], Math.min(1, scores[other]));
      scores[other] = 0;
    }

    return ranking.ranked();
  });

  return neighborListsByChannel(size, new Map(Array.zip(indexes, lists)));
};

export interface FuseGraphOptions {
  readonly features: ReadonlyArray<ChannelFeatures>;
  readonly text: NeighborLists;
  readonly social: NeighborLists;
  readonly k: number;
}

const textShare = (feature: ChannelFeatures) => {
  const smallness = Number.clamp(
    (LARGE_CHANNEL_MEMBERS - feature.humanMembers.length) /
      (LARGE_CHANNEL_MEMBERS - SMALL_CHANNEL_MEMBERS),
    { minimum: 0, maximum: 1 },
  );

  return (
    LARGE_CHANNEL_TEXT_SHARE + (SMALL_CHANNEL_TEXT_SHARE - LARGE_CHANNEL_TEXT_SHARE) * smallness
  );
};

const pairKey = (left: number, right: number) =>
  `${Math.min(left, right)}:${Math.max(left, right)}`;

const symmetricWeights = (lists: NeighborLists) => {
  const weights = new Map<string, number>();

  lists.forEach((neighbors, source) => {
    for (const { index, weight } of neighbors) {
      const key = pairKey(source, index);

      weights.set(key, Math.max(weights.get(key) ?? 0, weight));
    }
  });

  return (left: number, right: number) => weights.get(pairKey(left, right)) ?? 0;
};

export const fuseGraph = (options: FuseGraphOptions): SimilarityGraph => {
  const { features, text, social, k } = options;
  const textWeight = symmetricWeights(text);
  const socialWeight = symmetricWeights(social);
  const shares = new Map(
    Array.map(features, (feature) => [feature.index, textShare(feature)] as const),
  );

  const nodes = pipe(
    features,
    Array.filter((feature) => feature.role === "graph"),
    Array.map((feature) => feature.index),
    Array.sort(Order.number),
  );
  const isNode = new Set(nodes);
  const categories = categoryLinks({ features, nodes, k });

  const fusedWeight = (left: number, right: number) => {
    const alpha = Math.max(shares.get(left) ?? 0, shares.get(right) ?? 0);
    const fused = alpha * textWeight(left, right) + (1 - alpha) * socialWeight(left, right);

    return categories.shared(left, right) ? fused + CATEGORY_EDGE_WEIGHT : fused;
  };

  const keptEdges = (node: number) => {
    const ranking = neighborRanking(k);
    const partners = new Set([
      ...Array.map([...text[node], ...social[node]], ({ index }) => index),
      ...categories.mates(node),
    ]);

    for (const partner of partners) {
      if (partner !== node && isNode.has(partner)) {
        ranking.offer(partner, fusedWeight(node, partner));
      }
    }

    return Array.map(ranking.ranked(), ({ index, weight }) => ({
      source: Math.min(node, index),
      target: Math.max(node, index),
      weight,
    }));
  };

  const edges = pipe(
    nodes,
    Array.flatMap(keptEdges),
    Array.filter((edge) => edge.weight >= MIN_EDGE_WEIGHT),
    Array.sort(EDGE_ORDER),
    Array.dedupeAdjacentWith(
      (left, right) => left.source === right.source && left.target === right.target,
    ),
  );

  return { nodes, edges };
};
