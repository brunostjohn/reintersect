import type { PrefetchJob } from "./types";
import { useZero } from "@reintersect/database/zero/react";
import { useCallback, useEffect, useState } from "react";
import { PrefetchJobSet } from "./jobSet";
import { prefetchScheduler } from "./scheduler";

export { useVisiblePrefetch, VISIBLE_PREFETCH_LIMIT } from "./useVisiblePrefetch";

const NO_JOBS: ReadonlyArray<PrefetchJob> = [];

const jobsSignature = (jobs: ReadonlyArray<PrefetchJob>) =>
  jobs.map(({ key, priority }) => `${priority}:${key}`).join("\u0000");

export const usePrefetch = (jobs: ReadonlyArray<PrefetchJob>, enabled = true) => {
  const zero = useZero();
  const [set] = useState(() => new PrefetchJobSet(prefetchScheduler));
  const held = enabled ? jobs : NO_JOBS;
  const signature = jobsSignature(held);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the signature is the jobs' stable identity; the inline jobs array changes reference every render
  useEffect(() => {
    set.sync(zero, held);
  }, [set, zero, signature]);

  useEffect(() => () => set.releaseAll(), [set]);
};

export const usePrefetchIntent = () => {
  const zero = useZero();

  return useCallback((job: PrefetchJob) => prefetchScheduler.intent(zero, job), [zero]);
};
