import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useEffect, useState } from "react";
import {
  useAnimatedReaction,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { loopStripCounts, loopStripKinds } from "@/components/chat/model/cardRows";
import { LOOP_STRIP_HEIGHT } from "@/components/circleChat/machine/LoopStrip";
import { useLoopStripHidden } from "@/components/circleChat/machine/loopStripState";
import { MACHINE_EASE } from "@/components/circleChat/machine/machineMotion";
import { PRESENCE_MS } from "@/components/native/presenceTiming";
import { useMyMemberId } from "@/lib/member";

interface LoopStripInsetOptions {
  readonly teamId: string;
  readonly since: number | null;
  readonly ready: boolean;
}

const useSteppedInset = (target: number) => {
  const reduceMotion = useReducedMotion();
  const [inset, setInset] = useState(target);
  const animated = useSharedValue(target);

  useEffect(() => {
    animated.set(
      reduceMotion ? target : withTiming(target, { duration: PRESENCE_MS, easing: MACHINE_EASE }),
    );
  }, [animated, reduceMotion, target]);

  useAnimatedReaction(
    () => Math.round(animated.get()),
    (next, previous) => {
      if (next !== previous) scheduleOnRN(setInset, next);
    },
  );

  return inset;
};

export const useLoopStripInset = ({ teamId, since, ready }: LoopStripInsetOptions) => {
  const viewerId = useMyMemberId();
  const hidden = useLoopStripHidden(teamId);
  const [rows] = useQuery(since !== null && queries.circleChat.catchUp({ teamId, since }));
  const shown =
    ready &&
    since !== null &&
    !hidden &&
    loopStripKinds(loopStripCounts({ rows: rows ?? [], since, viewerId })).length > 0;

  return useSteppedInset(shown ? LOOP_STRIP_HEIGHT : 0);
};
