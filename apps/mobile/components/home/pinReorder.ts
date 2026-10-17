import { Option } from "effect";

export type PinStep = "up" | "down";

export interface PinNeighbours {
  readonly beforeId: string | null;
  readonly afterId: string | null;
}

export interface PinStepOptions {
  readonly ids: ReadonlyArray<string>;
  readonly id: string;
  readonly direction: PinStep;
}

export const pinStepMove = ({ ids, id, direction }: PinStepOptions) => {
  const index = ids.indexOf(id);
  const neighbour = ids[direction === "up" ? index - 1 : index + 1];

  if (index === -1 || neighbour === undefined) return Option.none<PinNeighbours>();

  const remaining = ids.filter((entry) => entry !== id);
  const neighbourIndex = remaining.indexOf(neighbour);
  const insertIndex = direction === "up" ? neighbourIndex : neighbourIndex + 1;

  return Option.some<PinNeighbours>({
    beforeId: remaining[insertIndex - 1] ?? null,
    afterId: remaining[insertIndex] ?? null,
  });
};
