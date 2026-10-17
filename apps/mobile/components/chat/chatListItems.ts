import type { ChatLanding, ChatRowEntry, ChatVisibleRange } from "@/hooks/chat/types";
import { Array, Option } from "effect";

export const chatItemType = <TRow>(
  entry: ChatRowEntry<TRow>,
  typeOf: ((row: TRow) => string) | undefined,
) => `row:${typeOf?.(entry.row) ?? "row"}`;

export const indexOfKey = <TRow>(entries: readonly ChatRowEntry<TRow>[], key: string) =>
  entries.findIndex((entry) => entry.key === key);

interface RenderedRange<TRow> {
  readonly data: readonly ChatRowEntry<TRow>[];
  readonly start: number;
  readonly end: number;
}

export const visibleRangeOf = <TRow>({ data, start, end }: RenderedRange<TRow>) =>
  start < 0 || end < start
    ? Option.none<ChatVisibleRange>()
    : Option.zipWith(Array.get(data, start), Array.get(data, end), (first, last) => ({
        firstKey: first.key,
        lastKey: last.key,
      }));

export const sameVisibleRange = (first: ChatVisibleRange | null, second: ChatVisibleRange) =>
  first?.firstKey === second.firstKey && first.lastKey === second.lastKey;

export interface ChatPlacement {
  readonly generation: number;
  readonly revision: number;
  readonly landingId: number | null;
  readonly key: string | null;
  readonly clearance: number;
  readonly index: number | null;
}

interface PlacementOptions {
  readonly generation: number;
  readonly landing: ChatLanding | null;
  readonly clearance: number;
  readonly ready: boolean;
  readonly indexOf: (key: string) => number;
  readonly empty: boolean;
}

interface PlacedIndexOptions {
  readonly key: string | null;
  readonly indexOf: (key: string) => number;
  readonly empty: boolean;
}

export const placementKey = ({ generation, revision }: ChatPlacement) =>
  `${generation}:${revision}`;

const placedIndex = ({ key, indexOf, empty }: PlacedIndexOptions) => {
  if (empty) return null;

  return key === null ? -1 : indexOf(key);
};

const placementOf = (options: PlacementOptions, revision: number): ChatPlacement => {
  const { generation, landing, clearance } = options;
  const owned = landing?.generation === generation ? landing : null;
  const key = owned?.target.kind === "key" ? owned.target.key : null;

  return {
    generation,
    revision,
    landingId: owned?.id ?? null,
    key,
    clearance,
    index: placedIndex({ ...options, key }),
  };
};

const isOutdated = (placement: ChatPlacement, options: PlacementOptions) => {
  const { landing, clearance, ready, indexOf } = options;
  if (ready || landing === null || !landing.veiled) return false;
  if (landing.generation !== placement.generation) return false;
  if (landing.id !== placement.landingId) return true;
  if (placement.key === null) return false;

  const shifted = placement.index !== null && indexOf(placement.key) !== placement.index;
  return shifted || clearance !== placement.clearance;
};

export const nextPlacement = (placement: ChatPlacement | null, options: PlacementOptions) => {
  if (placement === null || placement.generation !== options.generation) {
    return placementOf(options, 0);
  }
  if (isOutdated(placement, options)) return placementOf(options, placement.revision + 1);
  if (placement.index !== null || options.empty) return placement;

  return { ...placement, index: placedIndex({ ...options, key: placement.key }) };
};

export const initialScrollOf = (placement: ChatPlacement | null) =>
  placement === null || placement.index === null || placement.index < 0
    ? { initialScrollAtEnd: true }
    : {
        initialScrollAtEnd: false,
        initialScrollIndex: {
          index: placement.index,
          viewOffset: placement.clearance,
          viewPosition: 0,
        },
      };

export type ChatLandingStep = "wait" | "placed" | "move";

interface LandingStepOptions {
  readonly landing: ChatLanding;
  readonly placement: ChatPlacement | null;
  readonly ready: boolean;
  readonly clearance: number;
  readonly index: number;
  readonly present: boolean;
}

export const landingStep = ({
  landing,
  placement,
  ready,
  clearance,
  index,
  present,
}: LandingStepOptions): ChatLandingStep => {
  if (!present) return "placed";
  if (placement === null || landing.generation !== placement.generation || !ready) return "wait";
  if (landing.id !== placement.landingId) return "move";
  if (landing.target.kind === "end") return "placed";

  return clearance === placement.clearance && index === placement.index ? "placed" : "move";
};
