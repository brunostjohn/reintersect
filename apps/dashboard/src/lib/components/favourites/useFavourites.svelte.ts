import type { FavouriteTarget } from "@reintersect/zero/mutations";
import type { FavoriteMoveMethod } from "$lib/analytics";
import type { ReorderIntent } from "$lib/dnd/sortable";
import { createId } from "@paralleldrive/cuid2";
import { mutators, queries } from "@reintersect/zero";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { analytics } from "$lib/analytics";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import {
  favouriteTargetId,
  favouriteTargetKey,
  favouriteTargetOf,
  hasResolvedTarget,
  type MoveDirection,
  moveIntent,
  reorderIndexes,
  rowMatchesTarget,
} from "./favouriteTarget";

export class FavouritesState {
  readonly #query = useZeroQuery(() => queries.favourites.mine());
  readonly #add = useZeroMutation(() => ({
    mutator: mutators.favourite.add,
    errorMessage: "Couldn't add to favorites.",
    key: (args: { target: FavouriteTarget }) => favouriteTargetKey(args.target),
  }));
  readonly #remove = useZeroMutation(() => ({
    mutator: mutators.favourite.remove,
    errorMessage: "Couldn't remove from favorites.",
    key: (args: { target: FavouriteTarget }) => favouriteTargetKey(args.target),
  }));
  readonly #reorder = useZeroMutation(() => ({
    mutator: mutators.favourite.reorder,
    errorMessage: "Couldn't reorder favorites.",
    key: (args: { id: string }) => args.id,
  }));
  readonly #rows = $derived((this.#query.current ?? []).filter(hasResolvedTarget));

  get rows() {
    return this.#rows;
  }

  #eventProperties(target: FavouriteTarget, countDelta: number) {
    return {
      target_kind: target._tag,
      target_id: favouriteTargetId(target),
      favorite_count: this.#rows.length + countDelta,
    };
  }

  get incompleteWithData() {
    return this.#query.incompleteWithData;
  }

  rowFor(target: FavouriteTarget) {
    return this.#rows.find((row) => rowMatchesTarget(row, target));
  }

  isFavourited(target: FavouriteTarget) {
    return this.rowFor(target) !== undefined;
  }

  isTogglePending(target: FavouriteTarget) {
    const key = favouriteTargetKey(target);

    return this.#add.isPendingFor(key) || this.#remove.isPendingFor(key);
  }

  isPendingFor(id: string) {
    return this.#reorder.isPendingFor(id);
  }

  toggle(target: FavouriteTarget) {
    if (this.isFavourited(target)) {
      void this.#remove.mutate({ target });
      analytics.capture("favorite_removed", this.#eventProperties(target, -1));
      return;
    }

    void this.#add.mutate({
      id: createId(),
      target,
      position: generateKeyBetween(this.#rows.at(-1)?.position ?? null, null),
    });
    analytics.capture("favorite_added", this.#eventProperties(target, 1));
  }

  reorder(intent: ReorderIntent, method: FavoriteMoveMethod) {
    const row = this.#rows.find(({ id }) => id === intent.id);

    void this.#reorder.mutate(intent);

    if (row === undefined) return;

    const { fromIndex, toIndex } = reorderIndexes(this.#rows, intent);
    const target = favouriteTargetOf(row);

    if (target !== null) {
      analytics.capture("favorite_moved", {
        ...this.#eventProperties(target, 0),
        method,
        from_index: fromIndex,
        to_index: toIndex,
      });
    }
  }

  canMove(target: FavouriteTarget, direction: MoveDirection) {
    const row = this.rowFor(target);

    return row !== undefined && moveIntent({ rows: this.#rows, id: row.id, direction }) !== null;
  }

  move(target: FavouriteTarget, direction: MoveDirection) {
    const row = this.rowFor(target);
    const intent =
      row === undefined ? null : moveIntent({ rows: this.#rows, id: row.id, direction });

    if (intent !== null) this.reorder(intent, "menu");
  }
}

export const useFavourites = () => new FavouritesState();
