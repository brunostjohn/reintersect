import type { RefObject } from "react";
import type { PrefetchJob } from "@/lib/prefetch/types";
import type { HomeJobOptions, HomePrefetchContext } from "./homeTargetPrefetch";
import type { HomeAppItem } from "./types";
import type { HomeBodyState } from "./useHomeBody";
import type { HomeUpcoming } from "./useHomeUpcoming";
import { useLayoutEffect, useRef } from "react";
import { useVisiblePrefetch } from "@/lib/prefetch/usePrefetch";
import { homeItemPrefetchJob } from "./homeTargetPrefetch";

export type HomePrefetchRef = RefObject<HomePrefetchContext>;

export type HomeJobBuilder = (options: HomeJobOptions) => PrefetchJob | null;

interface HomePrefetchOptions {
  readonly body: HomeBodyState;
  readonly upcoming: HomeUpcoming;
}

export const useHomePrefetch = ({ body, upcoming }: HomePrefetchOptions) => {
  const context: HomePrefetchContext = {
    chatEnabled: body.circles.chatEnabled,
    myMemberId: upcoming.myMemberId,
    circleSignals: body.circles.signals,
    now: upcoming.nowMs,
  };
  const ref = useRef(context);

  useLayoutEffect(() => {
    ref.current = context;
  });

  const visible = useVisiblePrefetch((item: HomeAppItem) =>
    homeItemPrefetchJob(item, { context: ref.current, priority: "visible" }),
  );

  return { context: ref, visible };
};
