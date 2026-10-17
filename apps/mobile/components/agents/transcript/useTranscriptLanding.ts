import type { LegendListRef } from "@legendapp/list/react-native";
import type { RefObject } from "react";
import { captureException } from "@sentry/react-native";
import { useEffect, useMemo, useRef, useState } from "react";

const LANDING_MAX_MS = 2000;

type TranscriptPlacement =
  | { readonly kind: "end" }
  | { readonly kind: "index"; readonly index: number; readonly clearance: number };

interface LandingTarget {
  readonly targetIndex: number;
  readonly clearance: number;
}

interface PlacementOptions extends LandingTarget {
  readonly anchored: boolean;
}

interface TranscriptLandingOptions extends PlacementOptions {
  readonly listRef: RefObject<LegendListRef | null>;
  readonly rowCount: number;
  readonly targetMissing: boolean;
}

const placementOf = ({
  anchored,
  targetIndex,
  clearance,
}: PlacementOptions): TranscriptPlacement =>
  anchored && targetIndex >= 0 ? { kind: "index", index: targetIndex, clearance } : { kind: "end" };

const landsOnFirstData = (placement: TranscriptPlacement, target: LandingTarget) =>
  placement.kind === "index" &&
  placement.index === target.targetIndex &&
  placement.clearance === target.clearance;

export const useTranscriptLanding = ({
  listRef,
  anchored,
  rowCount,
  targetIndex,
  targetMissing,
  clearance,
}: TranscriptLandingOptions) => {
  const [landed, setLanded] = useState(!anchored);
  const [ready, setReady] = useState(false);
  const [placement, setPlacement] = useState<TranscriptPlacement | null>(null);
  const latest = useRef({ rowCount, targetIndex, clearance });
  const placed = placement ?? placementOf({ anchored, targetIndex, clearance });

  latest.current = { rowCount, targetIndex, clearance };
  if (placement === null && rowCount > 0) setPlacement(placed);

  useEffect(() => {
    if (landed) return;
    if (targetMissing) {
      setLanded(true);
      return;
    }

    const timer = setTimeout(() => setLanded(true), LANDING_MAX_MS);

    return () => clearTimeout(timer);
  }, [landed, targetMissing]);

  useEffect(() => {
    if (landed || !ready || targetIndex < 0) return;

    void listRef.current
      ?.scrollToIndex({
        index: targetIndex,
        animated: false,
        viewOffset: clearance,
        viewPosition: 0,
      })
      .then(() => setLanded(true), captureException);
  }, [landed, ready, targetIndex, clearance, listRef]);

  const placedIndex = placed.kind === "index" ? placed.index : -1;
  const placedClearance = placed.kind === "index" ? placed.clearance : 0;
  const initialScroll = useMemo(
    () =>
      placedIndex < 0
        ? { initialScrollAtEnd: true }
        : {
            initialScrollAtEnd: false,
            initialScrollIndex: {
              index: placedIndex,
              viewOffset: placedClearance,
              viewPosition: 0,
            },
          },
    [placedIndex, placedClearance],
  );

  return {
    landed,
    ready,
    initialScroll,
    onReady: () => {
      const target = latest.current;
      if (target.rowCount === 0) return;

      setReady(true);
      if (landsOnFirstData(placed, target)) setLanded(true);
    },
  };
};
