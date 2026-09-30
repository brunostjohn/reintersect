import { isActiveDecisionRunStatus } from "@reintersect/decisions/utils";

const STALE_PENDING_MS = 15 * 60 * 1000;

interface DecisionRunState {
  id: string;
  status: string;
  updatedAt: number;
}

interface DecisionStatePost {
  currentDecisionId: string | null;
  latestDecisionRunId: string | null;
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
  const decided = $derived(post().currentDecisionId != null || post().currentDecision != null);
  const loading = $derived(
    (post().currentDecisionId != null && post().currentDecision?.id !== post().currentDecisionId) ||
      (post().latestDecisionRunId != null && latestRun?.id !== post().latestDecisionRunId),
  );

  $effect(() => {
    if (!isActiveRun || latestRun == null) return;

    const remaining = STALE_PENDING_MS - (Date.now() - latestRun.updatedAt);
    if (remaining <= 0) return;

    const timeout = window.setTimeout(() => (clock = Date.now()), remaining);
    return () => window.clearTimeout(timeout);
  });

  return {
    get loading() {
      return loading;
    },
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
