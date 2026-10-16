import type { IntegrationBlockAudienceSlot } from "./types.ts";
import { Array, HashSet, Option, pipe } from "effect";
import { sanitizeBlockUiDocument } from "#isomorphic/blockUi/index.ts";

export class AudienceSlots {
  readonly #rows: () => ReadonlyArray<IntegrationBlockAudienceSlot>;
  readonly #entered: HashSet.HashSet<string>;

  constructor(
    rows: () => ReadonlyArray<IntegrationBlockAudienceSlot>,
    entered: HashSet.HashSet<string> = HashSet.empty(),
  ) {
    this.#rows = rows;
    this.#entered = entered;
  }

  treeOf(slot: string) {
    return pipe(
      Option.liftPredicate(slot, (name) => !HashSet.has(this.#entered, name)),
      Option.flatMap((name) => Array.findFirst(this.#rows(), (row) => row.slot === name)),
      Option.map((row) => row.tree),
      Option.getOrUndefined,
    );
  }

  nodeOf(slot: string) {
    return pipe(
      Option.fromNullable(this.treeOf(slot)),
      Option.flatMap((tree) => Array.head(sanitizeBlockUiDocument(tree).content)),
      Option.getOrUndefined,
    );
  }

  typeOf(slot: string) {
    return this.nodeOf(slot)?.type;
  }

  trees() {
    return Array.map(this.#rows(), (row) => row.tree);
  }

  enter(slot: string) {
    return new AudienceSlots(this.#rows, HashSet.add(this.#entered, slot));
  }
}
