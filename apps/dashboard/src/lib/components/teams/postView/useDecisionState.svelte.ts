import { isActiveDecisionRunStatus } from "@reintersect/decisions/runStatus";

const STALE_PENDING_MS = 15 * 60 * 1000;

interface DecisionRunState {
  status: string;
  updatedAt: number;
}

interface DecisionStatePost {
  currentDecision: { id: string } | undefined;
  latestDecisionRun: DecisionRunState | undefined;
}

export const useDecisionState = (post: () => DecisionStatePost) => {
  const latestRun = $derived(post().latestDecisionRun ?? null);
  const isActiveRun = $derived(latestRun != null && isActiveDecisionRunStatus(latestRun.status));

  let clock = $state(Date.now());

  const pending = $derived(isActiveRun && clock - (latestRun?.updatedAt ?? 0) < STALE_PENDING_MS);
  const failed = $derived(
    latestRun?.status === "failed" ||
      latestRun?.status === "insufficient" ||
      (isActiveRun && !pending),
  );
  const decided = $derived(post().currentDecision != null);

  $effect(() => {
    if (!isActiveRun || latestRun == null) return;

    const remaining = STALE_PENDING_MS - (Date.now() - latestRun.updatedAt);
    if (remaining <= 0) return;

    const timeout = window.setTimeout(() => (clock = Date.now()), remaining);
    return () => window.clearTimeout(timeout);
  });

  return {
    get pending() {
      return pending;
    },
    get failed() {
      return failed;
    },
    get decided() {
      return decided;
    },
  };
};
