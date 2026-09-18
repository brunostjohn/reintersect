import type { DecisionRevisionState } from "./types";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

interface DecisionRevisionOptions {
  decisionId: string | null;
  postId: string;
  active: boolean;
}

export const useDecisionRevision = (options: () => DecisionRevisionOptions) => {
  const query = useZeroQuery(
    () => {
      const { decisionId, postId, active } = options();
      return active && decisionId ? queries.decisions.byId({ decisionId, postId }) : undefined;
    },
    { ttl: "5m" },
  );
  const decision = $derived(query.current);
  const currentDecisionId = $derived(decision?.post?.currentDecisionId ?? null);
  const isCurrent = $derived(decision !== undefined && decision.id === currentDecisionId);
  const successor = useZeroQuery(() =>
    options().active && decision && !isCurrent
      ? queries.decisions.nextForPost({ postId: decision.postId, createdAfter: decision.createdAt })
      : undefined,
  );
  const status = $derived.by(() => {
    if (isCurrent) return "current";
    if (currentDecisionId !== null || successor.current) return "superseded";
    return "removed";
  });
  const state: DecisionRevisionState = $derived.by(() => {
    if (query.error) return { kind: "error" };
    if (decision) {
      return {
        kind: "ready",
        decision,
        currentDecisionId,
        supersededAt: isCurrent ? null : (successor.current?.createdAt ?? null),
        status,
      };
    }
    return { kind: query.notFound ? "unavailable" : "loading" };
  });

  return {
    get state() {
      return state;
    },
  };
};
