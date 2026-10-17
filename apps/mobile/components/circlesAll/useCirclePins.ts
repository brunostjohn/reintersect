import type { CircleSignal } from "./circleSignals";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { CIRCLE_PIN_LIMIT } from "@reintersect/zero/mutations";
import { Array, Option, Order } from "effect";
import { runReportedMutation } from "./reportedMutation";

export type PinDirection = "up" | "down";

interface PinRow {
  readonly id: string;
  readonly position: string;
}

interface PinMoveOptions {
  readonly rows: ReadonlyArray<PinRow>;
  readonly id: string;
  readonly direction: PinDirection;
}

const BY_POSITION = Order.mapInput(Order.string, ({ position }: PinRow) => position);

const pinMoveTarget = ({ rows, id, direction }: PinMoveOptions) => {
  const index = rows.findIndex((row) => row.id === id);
  const neighbour = rows[direction === "up" ? index - 1 : index + 1];

  if (index === -1 || neighbour === undefined) return Option.none();

  const remaining = rows.filter((row) => row.id !== id);
  const neighbourIndex = remaining.findIndex((row) => row.id === neighbour.id);
  const insertIndex = direction === "up" ? neighbourIndex : neighbourIndex + 1;

  return Option.some({
    beforeId: remaining[insertIndex - 1]?.id ?? null,
    afterId: remaining[insertIndex]?.id ?? null,
  });
};

export const useCirclePins = (signals: ReadonlyArray<CircleSignal>) => {
  const z = useZero();
  const rows = Array.sort(
    Array.filterMap(signals, ({ teamId, pinPosition }) =>
      pinPosition === null ? Option.none() : Option.some({ id: teamId, position: pinPosition }),
    ),
    BY_POSITION,
  );

  const pin = (teamId: string) =>
    runReportedMutation(
      () => z.mutate(mutators.circleMembership.pin({ teamId, position: "" })),
      m.circles_pin_failed(),
    );

  const unpin = (teamId: string) =>
    runReportedMutation(
      () => z.mutate(mutators.circleMembership.unpin({ teamId })),
      m.circles_unpin_failed(),
    );

  const canMove = (teamId: string, direction: PinDirection) =>
    Option.isSome(pinMoveTarget({ rows, id: teamId, direction }));

  const move = (teamId: string, direction: PinDirection) => {
    const target = pinMoveTarget({ rows, id: teamId, direction });

    if (Option.isNone(target)) return;

    runReportedMutation(
      () =>
        z.mutate(
          mutators.circleMembership.movePin({
            teamId,
            position: "",
            beforeTeamId: target.value.beforeId,
            afterTeamId: target.value.afterId,
            method: "menu",
          }),
        ),
      m.circles_pin_move_failed(),
    );
  };

  return {
    full: rows.length >= CIRCLE_PIN_LIMIT,
    isPinned: (teamId: string) => Array.some(rows, ({ id }) => id === teamId),
    pin,
    unpin,
    canMove,
    move,
  };
};

export type CirclePins = ReturnType<typeof useCirclePins>;
