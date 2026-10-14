import type { PinMoveMethod } from "$lib/dnd/pinnedRowDnd.svelte";
import type { DropPosition, PositionedRow, ReorderIntent } from "$lib/dnd/sortable";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators, queries } from "@reintersect/zero";
import { PERSON_PIN_LIMIT } from "@reintersect/zero/mutations";
import { Array, Option, Order } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { moveIntent } from "$lib/dnd/sortable";

const BY_POSITION = Order.mapInput(Order.string, ({ position }: PositionedRow) => position);

export class PersonPinsState {
  readonly #people = useZeroQuery(() => queries.people.myPeople());
  readonly #pin = useZeroMutation(() => ({
    mutator: mutators.personPin.pin,
    errorMessage: m.people_pin_failed(),
    key: (args: { personId: string }) => args.personId,
  }));
  readonly #unpin = useZeroMutation(() => ({
    mutator: mutators.personPin.unpin,
    errorMessage: m.people_unpin_failed(),
    key: (args: { personId: string }) => args.personId,
  }));
  readonly #move = useZeroMutation(() => ({
    mutator: mutators.personPin.move,
    errorMessage: m.people_pin_move_failed(),
    key: (args: { personId: string }) => args.personId,
  }));
  readonly #rows = $derived(
    Array.sort(
      Array.filterMap(this.#people.current ?? [], ({ id, pinnedBy }) =>
        Option.map(Option.fromNullable(pinnedBy), ({ position }) => ({ id, position })),
      ),
      BY_POSITION,
    ),
  );

  get rows() {
    return this.#rows;
  }

  get full() {
    return this.#rows.length >= PERSON_PIN_LIMIT;
  }

  isPinned(personId: string) {
    return Array.some(this.#rows, ({ id }) => id === personId);
  }

  isPending(personId: string) {
    return (
      this.#pin.isPendingFor(personId) ||
      this.#unpin.isPendingFor(personId) ||
      this.#move.isPendingFor(personId)
    );
  }

  pin(personId: string) {
    const last = Option.getOrNull(Option.map(Array.last(this.#rows), ({ position }) => position));

    void this.#pin.mutate({ id: createId(), personId, position: generateKeyBetween(last, null) });
  }

  unpin(personId: string) {
    void this.#unpin.mutate({ personId });
  }

  reorder(intent: ReorderIntent, method: PinMoveMethod) {
    void this.#move.mutate({
      personId: intent.id,
      position: intent.position,
      beforePersonId: intent.beforeId,
      afterPersonId: intent.afterId,
      method,
    });
  }

  canMove(personId: string, direction: DropPosition) {
    return moveIntent({ items: this.#rows, id: personId, direction }) !== null;
  }

  move(personId: string, direction: DropPosition) {
    const intent = moveIntent({ items: this.#rows, id: personId, direction });

    if (intent !== null) this.reorder(intent, "menu");
  }
}

export const usePersonPins = () => new PersonPinsState();
