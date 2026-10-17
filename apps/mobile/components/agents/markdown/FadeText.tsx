import { useContext, useEffect, useMemo, useReducer, useRef } from "react";
import { Easing, Text } from "react-native";
import { arrivalStamp, fadeProgress, fadeRuns, isFading, wordsOf } from "@/lib/agents/streamFade";
import { stampArrivals } from "./fadeArrivals";
import { wakeAfterFrame } from "./fadeClock";
import { ArrivalScopeContext, BlockPathContext, useBlockFresh, useStreamFade } from "./streamFade";

const easeIn = Easing.bezier(0.42, 0, 1, 1);

const NO_ARRIVALS: readonly number[] = [];

const SETTLED_AT = 0;

interface OwnedArrivals {
  readonly sighting: string | undefined;
  readonly stamps: readonly number[];
}

export const FadeText = ({ text }: { text: string }) => {
  // i18n-ignore: React Compiler directive
  "use no memo";
  const enabled = useStreamFade();
  const fresh = useBlockFresh();
  const scope = useContext(ArrivalScopeContext);
  const path = useContext(BlockPathContext);
  const sighting = scope === undefined ? undefined : `${scope}${path}`;
  const arrivals = useRef<OwnedArrivals>({ sighting, stamps: NO_ARRIVALS });
  const [, tick] = useReducer((count: number) => count + 1, 0);
  const words = useMemo(() => wordsOf(text), [text]);
  const now = Date.now();
  const previous = arrivals.current.sighting === sighting ? arrivals.current.stamps : NO_ARRIVALS;
  const arriving = enabled && (fresh || previous !== NO_ARRIVALS);
  const stamps = stampArrivals({
    arrivals: previous,
    count: words.length,
    now: arriving ? arrivalStamp(now) : SETTLED_AT,
  });

  arrivals.current = { sighting, stamps };

  const fading = enabled && isFading(stamps, now);

  useEffect(() => {
    if (!fading) return;

    return wakeAfterFrame(tick);
  });

  if (!fading) return text;
  return fadeRuns({ words, arrivals: stamps, now }).map((run, index) =>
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
