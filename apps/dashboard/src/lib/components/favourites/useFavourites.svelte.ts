import type { FavouriteTarget } from "@reintersect/zero/mutations";
import type { FavoriteMoveMethod } from "$lib/analytics";
import type { ReorderIntent } from "$lib/dnd/sortable";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators, queries } from "@reintersect/zero";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import {
  favouriteTargetKey,
  hasResolvedTarget,
  type MoveDirection,
  moveIntent,
  rowMatchesTarget,
} from "./favouriteTarget";

export class FavouritesState {
  readonly #query = useZeroQuery(() => queries.favourites.mine());
  readonly #add = useZeroMutation(() => ({
    mutator: mutators.favourite.add,
    errorMessage: m.sidebar_favourites_add_failed(),
    key: (args: { target: FavouriteTarget }) => favouriteTargetKey(args.target),
  }));
  readonly #remove = useZeroMutation(() => ({
    mutator: mutators.favourite.remove,
    errorMessage: m.sidebar_favourites_remove_failed(),
    key: (args: { target: FavouriteTarget }) => favouriteTargetKey(args.target),
  }));
  readonly #reorder = useZeroMutation(() => ({
    mutator: mutators.favourite.reorder,
    errorMessage: m.sidebar_favourites_reorder_failed(),
    key: (args: { id: string }) => args.id,
  }));
  readonly #rows = $derived((this.#query.current ?? []).filter(hasResolvedTarget));

  get rows() {
    return this.#rows;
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
      return;
    }

    void this.#add.mutate({
      id: createId(),
      target,
      position: generateKeyBetween(this.#rows.at(-1)?.position ?? null, null),
    });
  }

  reorder(intent: ReorderIntent, method: FavoriteMoveMethod) {
    void this.#reorder.mutate({ ...intent, method });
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
