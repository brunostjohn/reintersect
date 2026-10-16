import type { DropPosition, PositionedRow, ReorderIntent } from "$lib/dnd/sortable";
import { m } from "@reintersect/copy/messages";
import { mutators, queries } from "@reintersect/zero";
import { CIRCLE_PIN_LIMIT } from "@reintersect/zero/mutations";
import { Array, Option, Order } from "effect";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { moveIntent } from "$lib/dnd/sortable";

export type PinMoveMethod = "drag" | "menu";

const BY_POSITION = Order.mapInput(Order.string, ({ position }: PositionedRow) => position);

export class CirclePinsState {
  readonly #memberships = useZeroQuery(() => queries.circles.myCircles());
  readonly #pin = useZeroMutation(() => ({
    mutator: mutators.circleMembership.pin,
    errorMessage: m.circles_pin_failed(),
    key: (args: { teamId: string }) => args.teamId,
  }));
  readonly #unpin = useZeroMutation(() => ({
    mutator: mutators.circleMembership.unpin,
    errorMessage: m.circles_unpin_failed(),
    key: (args: { teamId: string }) => args.teamId,
  }));
  readonly #move = useZeroMutation(() => ({
    mutator: mutators.circleMembership.movePin,
    errorMessage: m.circles_pin_move_failed(),
    key: (args: { teamId: string }) => args.teamId,
  }));
  readonly #rows = $derived(
    Array.sort(
      Array.filterMap(this.#memberships.current ?? [], ({ teamId, pinPosition, team }) =>
        Option.flatMap(Option.fromNullable(team), ({ external }) =>
          Option.map(Option.fromNullable(pinPosition), (position) => ({
            id: teamId,
            position,
            external,
          })),
        ),
      ),
      BY_POSITION,
    ),
  );

  get rows() {
    return this.#rows;
  }

  #rowsFor(teamId: string) {
    const external = this.#memberships.current?.find((row) => row.teamId === teamId)?.team
      ?.external;

    return Array.filter(this.#rows, (row) => row.external === external);
  }

  isFull(teamId: string) {
    return this.#rowsFor(teamId).length >= CIRCLE_PIN_LIMIT;
  }

  isPinned(teamId: string) {
    return Array.some(this.#rows, ({ id }) => id === teamId);
  }

  isPending(teamId: string) {
    return (
      this.#pin.isPendingFor(teamId) ||
      this.#unpin.isPendingFor(teamId) ||
      this.#move.isPendingFor(teamId)
    );
  }

  pin(teamId: string) {
    const last = Option.getOrNull(
      Option.map(Array.last(this.#rowsFor(teamId)), ({ position }) => position),
    );

    void this.#pin.mutate({ teamId, position: generateKeyBetween(last, null) });
  }

  unpin(teamId: string) {
    void this.#unpin.mutate({ teamId });
  }

  reorder(intent: ReorderIntent, method: PinMoveMethod) {
    void this.#move.mutate({
      teamId: intent.id,
      position: intent.position,
      beforeTeamId: intent.beforeId,
      afterTeamId: intent.afterId,
      method,
    });
  }

  canMove(teamId: string, direction: DropPosition) {
    return moveIntent({ items: this.#rowsFor(teamId), id: teamId, direction }) !== null;
  }

  move(teamId: string, direction: DropPosition) {
    const intent = moveIntent({ items: this.#rowsFor(teamId), id: teamId, direction });

    if (intent !== null) this.reorder(intent, "menu");
  }
}

export const useCirclePins = () => new CirclePinsState();
