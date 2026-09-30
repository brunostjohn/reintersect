import type { DecisionRevisionRecord, DecisionRevisionState } from "./types";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

interface DecisionRevisionOptions {
  decisionId: string | null;
  postId: string;
  active: boolean;
  decision?: DecisionRevisionRecord;
}

export const useDecisionRevision = (options: () => DecisionRevisionOptions) => {
  const supplied = $derived.by(() => {
    const { decision, decisionId, postId } = options();

    return decision?.id === decisionId && decision?.postId === postId ? decision : undefined;
  });
  const query = useZeroQuery(
    () => {
      const { decisionId, postId, active } = options();
      return active && decisionId && !supplied
        ? queries.decisions.byId({ decisionId, postId })
        : undefined;
    },
    { ttl: "5m" },
  );
  const decision = $derived(supplied ?? query.current);
  const currentDecisionId = $derived(decision?.post?.currentDecisionId ?? null);
  const isCurrent = $derived(decision !== undefined && decision.id === currentDecisionId);
  const successor = useZeroQuery(() =>
    options().active && decision && !isCurrent
      ? queries.decisions.nextForPost({ postId: decision.postId, createdAfter: decision.createdAt })
      : undefined,
  );
  const nextDecision = $derived(successor.stale ? undefined : successor.current);
  const status = $derived.by(() => {
    if (isCurrent) return "current";
    if (currentDecisionId !== null || nextDecision) return "superseded";
    return "removed";
  });
  const unresolvedSuccessor = $derived(currentDecisionId === null && !nextDecision);
  const supersededAt = $derived(isCurrent ? null : (nextDecision?.createdAt ?? null));
  const revisionStale = $derived(!supplied && query.stale);
  const revisionError = $derived(supplied ? undefined : query.error);
  const successorError = $derived(unresolvedSuccessor && !successor.stale && successor.error);
  const successorLoading = $derived(
    unresolvedSuccessor && (successor.stale || !successor.notFound),
  );
  const state: DecisionRevisionState = $derived.by(() => {
    if (revisionStale) return { kind: "loading" };
    if (revisionError) return { kind: "error" };
    if (!decision) return { kind: query.notFound ? "unavailable" : "loading" };
    if (!decision.post) return { kind: "loading" };
    if (successorError) return { kind: "error" };
    if (successorLoading) return { kind: "loading" };

    return {
      kind: "ready",
      decision,
      currentDecisionId,
      supersededAt,
      status,
    };
  });

  return {
    get state() {
      return state;
    },
  };
};
