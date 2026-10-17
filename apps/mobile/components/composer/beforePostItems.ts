import { Array } from "effect";

export type BeforePostSection = "settled" | "people" | "similar";

type SettledEntry =
  | { readonly kind: "decision"; readonly decisionId: string }
  | { readonly kind: "call"; readonly memoryId: string };

interface OwnerEntry {
  readonly memberId: string;
}

interface SimilarEntry {
  readonly id: string;
}

export type BeforePostItem<D extends SettledEntry, O extends OwnerEntry, S extends SimilarEntry> =
  | { readonly kind: "header"; readonly key: string; readonly section: BeforePostSection }
  | { readonly kind: "decision"; readonly key: string; readonly decision: D }
  | { readonly kind: "memory"; readonly key: string; readonly decision: D }
  | { readonly kind: "owner"; readonly key: string; readonly owner: O }
  | { readonly kind: "similar"; readonly key: string; readonly hit: S; readonly rank: number };

export interface BeforePostItemsInput<
  D extends SettledEntry,
  O extends OwnerEntry,
  S extends SimilarEntry,
> {
  readonly decisions: ReadonlyArray<D>;
  readonly owners: ReadonlyArray<O>;
  readonly similar: ReadonlyArray<S>;
}

const header = (section: BeforePostSection, count: number) =>
  count > 0 ? [{ kind: "header" as const, key: `header:${section}`, section }] : [];

export const beforePostItems = <
  D extends SettledEntry,
  O extends OwnerEntry,
  S extends SimilarEntry,
>({
  decisions,
  owners,
  similar,
}: BeforePostItemsInput<D, O, S>): ReadonlyArray<BeforePostItem<D, O, S>> => [
  ...header("settled", decisions.length),
  ...Array.map(
    decisions,
    (decision): BeforePostItem<D, O, S> =>
      decision.kind === "decision"
        ? { kind: "decision", key: `decision:${decision.decisionId}`, decision }
        : { kind: "memory", key: `memory:${decision.memoryId}`, decision },
  ),
  ...header("people", owners.length),
  ...Array.map(owners, (owner) => ({
    kind: "owner" as const,
    key: `owner:${owner.memberId}`,
    owner,
  })),
  ...header("similar", similar.length),
  ...Array.map(similar, (hit, rank) => ({
    kind: "similar" as const,
    key: `similar:${hit.id}`,
    hit,
    rank,
  })),
];

const ITEM_HEIGHT: Record<BeforePostItem<SettledEntry, OwnerEntry, SimilarEntry>["kind"], number> =
  {
    header: 32,
    decision: 44,
    memory: 52,
    owner: 52,
    similar: 52,
  };

export const beforePostEstimate = (
  items: ReadonlyArray<BeforePostItem<SettledEntry, OwnerEntry, SimilarEntry>>,
) => items.reduce((total, item) => total + ITEM_HEIGHT[item.kind], 0);
