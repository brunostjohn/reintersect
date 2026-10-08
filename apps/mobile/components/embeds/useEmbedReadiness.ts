import type { EmbedTarget } from "@reintersect/effect/schema/embeds";
import type { WebViewMessageEvent } from "react-native-webview";
import { Option } from "effect";
import { useEffect, useState } from "react";
import { FRAME_LOADED_MESSAGE, isSocialTarget, socialResizeHeight } from "./embedFrame";

const SOCIAL_MEASURE_TIMEOUT_MS = 8000;

export const useEmbedReadiness = (target: EmbedTarget, near: boolean) => {
  const [loaded, setLoaded] = useState(false);
  const [measured, setMeasured] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const social = isSocialTarget(target) ? target : null;

  useEffect(() => {
    if (!(social && near) || measured !== null) return;
    const timer = setTimeout(() => setTimedOut(true), SOCIAL_MEASURE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [social, near, measured]);

  const onMessage = ({ nativeEvent }: WebViewMessageEvent) => {
    if (nativeEvent.data === FRAME_LOADED_MESSAGE) {
      setLoaded(true);
      return;
    }
    if (!social) return;
    const height = socialResizeHeight(social, nativeEvent.data);
    if (Option.isSome(height)) setMeasured(height.value);
  };

  return {
    measured,
    ready: social ? measured !== null : loaded,
    failed: timedOut && measured === null,
    onMessage,
  };
};
