import { useEffect, useReducer, useRef } from "react";
import { Easing, Text } from "react-native";
import { fadeProgress, fadeRuns, isFading, withArrivals, wordsOf } from "@/lib/agents/streamFade";
import { useStreamFade } from "./streamFade";

const TICK_MS = 33;

const easeIn = Easing.bezier(0.42, 0, 1, 1);

const NO_ARRIVALS: readonly number[] = [];

const SETTLED_AT = 0;

export const FadeText = ({ text }: { text: string }) => {
  // i18n-ignore: React Compiler directive
  "use no memo";
  const enabled = useStreamFade();
  const arrivals = useRef(NO_ARRIVALS);
  const [, tick] = useReducer((count: number) => count + 1, 0);
  const now = Date.now();
  const words = wordsOf(text);

  arrivals.current = withArrivals(arrivals.current, words.length, enabled ? now : SETTLED_AT);

  const fading = enabled && isFading(arrivals.current, now);

  useEffect(() => {
    if (!fading) return;
    const timer = setTimeout(tick, TICK_MS);

    return () => clearTimeout(timer);
  });

  if (!fading) return text;
  return fadeRuns({ words, arrivals: arrivals.current, now }).map((run, index) =>
    run.arrivedAt === undefined ? (
      run.text
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional within one text leaf
      <Text key={index} style={{ opacity: easeIn(fadeProgress(run.arrivedAt, now)) }}>
        {run.text}
      </Text>
    ),
  );
};
