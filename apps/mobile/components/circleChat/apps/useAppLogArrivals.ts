import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from "react-native";
import { Array } from "effect";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";
import { logScrollState, splitArrivals, unknownKeys } from "./appLogArrivals";

export const ARRIVAL_MS = 200;

const ARRIVAL_SETTLE_MS = ARRIVAL_MS * 2;

const NO_ARRIVALS: ReadonlySet<string> = new Set();

interface AppLogArrivalsOptions<Row> {
  readonly rows: ReadonlyArray<Row>;
  readonly settled: boolean;
  readonly topInset: number;
  readonly keyOf: (row: Row) => string;
}

interface Reveal {
  readonly id: number;
  readonly animated: boolean;
}

const AT_HEAD = { atHead: true, away: false };

export const useAppLogArrivals = <Row>({
  rows,
  settled,
  topInset,
  keyOf,
}: AppLogArrivalsOptions<Row>) => {
  const scrollRef = useRef<ScrollView>(null);
  const reduceMotion = useReducedMotion();
  const restingTop = useRef<number | null>(null);
  const dragged = useRef(false);
  const [scroll, setScroll] = useState(AT_HEAD);
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  const [arrived, setArrived] = useState(NO_ARRIVALS);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const split = splitArrivals({ rows, known, keyOf });
  const keys = Array.map(rows, keyOf);
  const keysKey = keys.join("\n");
  const heldKeys = Array.map(split.held, keyOf);

  const revealAll = () => {
    setKnown(new Set(keys));
    setArrived(reduceMotion ? NO_ARRIVALS : new Set(heldKeys));
    setReveal((current) => ({ id: (current?.id ?? 0) + 1, animated: !reduceMotion }));
  };

  useEffect(() => {
    if (reveal === null) return;

    const frame = requestAnimationFrame(() =>
      scrollRef.current?.scrollTo({
        y: restingTop.current ?? -topInset,
        animated: reveal.animated,
      }),
    );

    return () => cancelAnimationFrame(frame);
  }, [reveal, topInset]);

  useEffect(() => {
    if (arrived.size === 0) return;

    const timer = setTimeout(() => setArrived(NO_ARRIVALS), ARRIVAL_SETTLE_MS);

    return () => clearTimeout(timer);
  }, [arrived]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: keysKey is the row set's identity; rows change reference on every Zero update
  useEffect(() => {
    if (known === null) {
      if (settled) setKnown(new Set(keys));
      return;
    }
    if (heldKeys.length > 0 && scroll.atHead) {
      revealAll();
      return;
    }

    const unseen = unknownKeys({ rows: split.shown, known, keyOf });
    if (unseen.length > 0) setKnown(new Set([...known, ...unseen]));
  }, [keysKey, known, scroll.atHead, settled]);

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = nativeEvent.contentOffset.y;

    if (!dragged.current) restingTop.current = Math.min(restingTop.current ?? offset, offset);

    const next = logScrollState({
      offset,
      restingTop: restingTop.current ?? -topInset,
      viewport: nativeEvent.layoutMeasurement.height,
    });

    if (next.atHead !== scroll.atHead || next.away !== scroll.away) setScroll(next);
  };

  return {
    scrollRef,
    shown: split.shown,
    arrived,
    heldCount: heldKeys.length,
    away: scroll.away,
    onScroll,
    onScrollBeginDrag: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      restingTop.current ??= nativeEvent.contentOffset.y;
      dragged.current = true;
    },
    showLatest: revealAll,
  };
};
