import type { LegendListRef } from "@legendapp/list/react-native";
import type { RefObject } from "react";
import type { ChatLanding } from "@/hooks/chat/types";
import type { ChatPlacement } from "./chatListItems";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { landingStep, nextPlacement, placementKey } from "./chatListItems";

export const LANDING_FALLBACK_MS = 1500;

interface ChatLandingOptions {
  listRef: RefObject<LegendListRef | null>;
  landing: ChatLanding | null;
  generation: number;
  mounted: boolean;
  indexOfKey: (key: string) => number;
  clearance: number;
  empty: boolean;
  onLanded: (id: number) => void;
}

type LandingSource = RefObject<ChatLandingOptions>;

const move = (source: LandingSource, landing: ChatLanding) => {
  const { listRef, indexOfKey, clearance } = source.current;
  const list = listRef.current;
  const cancelled = { value: false };
  const land = () => {
    if (!cancelled.value) source.current.onLanded(landing.id);
  };

  if (list === null) {
    land();
    return undefined;
  }

  const scroll =
    landing.target.kind === "end"
      ? list.scrollToEnd({ animated: landing.animated })
      : list.scrollToIndex({
          index: indexOfKey(landing.target.key),
          animated: landing.animated,
          viewPosition: 0,
          viewOffset: clearance,
        });
  void scroll.then(land);

  return () => {
    cancelled.value = true;
  };
};

export const useChatLanding = (options: ChatLandingOptions) => {
  const { landing, generation, mounted, clearance, empty, indexOfKey } = options;
  const source = useRef(options);
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const [placement, setPlacement] = useState<ChatPlacement | null>(null);
  const isReady = (current: ChatPlacement | null) =>
    current !== null && readyKey === placementKey(current);
  const placed = mounted
    ? nextPlacement(placement, {
        generation,
        landing,
        clearance,
        ready: isReady(placement),
        indexOf: indexOfKey,
        empty,
      })
    : null;

  if (placed !== placement) setPlacement(placed);
  if (!mounted && readyKey !== null) setReadyKey(null);

  const ready = isReady(placed);
  const landingIndex = landing?.target.kind === "key" ? indexOfKey(landing.target.key) : -1;
  const step =
    landing === null
      ? null
      : landingStep({
          landing,
          placement: placed,
          ready,
          clearance,
          index: landingIndex,
          present: !empty && (landing.target.kind === "end" || landingIndex >= 0),
        });
  const landingId = landing?.id ?? null;

  useLayoutEffect(() => {
    source.current = options;
  });

  useEffect(() => {
    const current = source.current.landing;
    if (current === null || current.id !== landingId || step === null) return undefined;
    if (step === "placed") {
      source.current.onLanded(current.id);
      return undefined;
    }

    const fallback = setTimeout(() => source.current.onLanded(current.id), LANDING_FALLBACK_MS);
    const cancel = step === "move" ? move(source, current) : undefined;

    return () => {
      clearTimeout(fallback);
      cancel?.();
    };
  }, [landingId, step]);

  return {
    placement: placed,
    dataKey: placed === null ? generation : placementKey(placed),
    ready,
    onReady: () => setReadyKey(placed === null ? null : placementKey(placed)),
  };
};
