import type { SearchMorphOrigin } from "@/components/tabBar/types";
import { useCallback, useEffect, useEffectEvent, useReducer, useState } from "react";
import { useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useSearchFieldFocused } from "@/components/search/searchFieldFocus";
import {
  useSearchChannel,
  useSearchFieldReady,
  useSearchShown,
} from "@/components/tabBar/SearchChrome";
import { SEARCH_GLASS_MORPH_AVAILABLE } from "@/components/tabBar/SearchGlassMorph";
import {
  SEARCH_BAR_FADE_MS,
  SEARCH_BAR_RETURN_AT_MS,
  SEARCH_CLOSE_LAND_MS,
  SEARCH_FADE_MS,
  SEARCH_ICONS_AT_MS,
  SEARCH_MORPH_SETTLE_MS,
  SEARCH_SWITCH_AT_MS,
} from "@/components/tabBar/searchMorphFrames";
import { SEARCH_MORPH_IDLE, searchMorphReducer } from "@/components/tabBar/searchMorphState";

const SEARCH_OPEN_TIMEOUT_MS = 2000;
const SEARCH_FOCUS_TIMEOUT_MS = 350;
const SEARCH_LAND_TIMEOUT_MS = 1000;
const FRAME_MS = 16;

export interface SearchMorphOptions {
  readonly onArrive: () => void;
  readonly onLeave: () => void;
}

export const useSearchMorph = ({ onArrive, onLeave }: SearchMorphOptions) => {
  const reduceMotion = useReducedMotion();
  const morphing = SEARCH_GLASS_MORPH_AVAILABLE && !reduceMotion;
  const channel = useSearchChannel();
  const shown = useSearchShown();
  const fieldReady = useSearchFieldReady();
  const fieldFocused = useSearchFieldFocused();
  const content = useSharedValue(1);
  const [state, dispatch] = useReducer(searchMorphReducer, SEARCH_MORPH_IDLE);
  const [fieldText, setFieldText] = useState("");
  const [origin, setOrigin] = useState<SearchMorphOrigin>();
  const { phase, stage, settled, switched, landing } = state;
  const arriveOnTab = useEffectEvent(() => onArrive());

  const reset = useCallback(() => {
    content.set(1);
    setOrigin(undefined);
    dispatch({ type: "reset" });
  }, [content]);

  const enter = (from: SearchMorphOrigin) => {
    if (phase !== "idle") return;
    setOrigin(from);
    setFieldText(channel?.current.query ?? "");
    dispatch({ type: "open", morphing });
    if (!morphing) onArrive();
  };

  useEffect(() => {
    if (phase !== "opening") return;
    content.set(withTiming(0, { duration: morphing ? SEARCH_BAR_FADE_MS : SEARCH_FADE_MS }));
    const timers = [
      setTimeout(
        () => dispatch({ type: "settle" }),
        morphing ? SEARCH_MORPH_SETTLE_MS : SEARCH_FADE_MS,
      ),
      setTimeout(reset, SEARCH_OPEN_TIMEOUT_MS),
    ];

    return () => timers.forEach(clearTimeout);
  }, [phase, morphing, content, reset]);

  useEffect(() => {
    if (phase !== "opening" || switched) return;
    const timer = setTimeout(() => {
      dispatch({ type: "switch" });
      arriveOnTab();
    }, SEARCH_SWITCH_AT_MS);

    return () => clearTimeout(timer);
  }, [phase, switched]);

  useEffect(() => {
    if (phase !== "opening" || !settled || !shown || !fieldReady) return;
    const focus = () => channel?.current.focus?.();
    focus();
    if (fieldFocused) {
      dispatch({ type: "arrive" });
      return;
    }
    const retry = setInterval(focus, FRAME_MS);
    const fallback = setTimeout(() => dispatch({ type: "arrive" }), SEARCH_FOCUS_TIMEOUT_MS);

    return () => {
      clearInterval(retry);
      clearTimeout(fallback);
    };
  }, [phase, settled, shown, fieldReady, fieldFocused, channel]);

  useEffect(() => {
    if (phase === "idle" && shown) dispatch({ type: "adopt" });
    if (phase === "searching" && !shown) reset();
  }, [phase, shown, reset]);

  useEffect(() => {
    const search = channel?.current;
    if (!search || phase !== "searching") return;
    search.exit = () => {
      setFieldText(search.query);
      setOrigin(undefined);
      dispatch({ type: "exit" });
    };

    return () => {
      search.exit = undefined;
    };
  }, [channel, phase]);

  useEffect(() => {
    if (phase !== "closing" || stage !== "unfocused") return;
    const retract = () => {
      content.set(morphing ? 1 : withTiming(1, { duration: SEARCH_FADE_MS }));
      dispatch({ type: "retract", morphing });
      onLeave();
    };
    content.set(0);
    const frame = requestAnimationFrame(retract);

    return () => cancelAnimationFrame(frame);
  }, [phase, stage, morphing, content, onLeave]);

  useEffect(() => {
    if (phase !== "closing" || stage !== "bar") return;
    if (!landing) {
      const timer = setTimeout(() => dispatch({ type: "land" }), SEARCH_LAND_TIMEOUT_MS);

      return () => clearTimeout(timer);
    }
    const timers = [
      setTimeout(() => dispatch({ type: "reveal" }), SEARCH_ICONS_AT_MS - FRAME_MS),
      setTimeout(() => dispatch({ type: "hand" }), SEARCH_BAR_RETURN_AT_MS - FRAME_MS),
      setTimeout(() => dispatch({ type: "land" }), SEARCH_CLOSE_LAND_MS - FRAME_MS),
    ];

    return () => timers.forEach(clearTimeout);
  }, [phase, stage, landing]);

  return {
    phase,
    stage,
    motion: state.motion,
    overlay: state.overlay,
    covering: phase === "opening" && switched && morphing,
    closing: phase === "closing",
    revealing: state.revealing,
    handing: state.handing,
    stowed: state.stowed,
    cueing: phase === "closing" && stage === "bar" && !landing && morphing,
    onRetractShown: () => dispatch({ type: "shown" }),
    content,
    materialized: state.glass,
    parked: state.parked,
    fieldText,
    origin,
    session: state.session,
    shown,
    enter,
  };
};
