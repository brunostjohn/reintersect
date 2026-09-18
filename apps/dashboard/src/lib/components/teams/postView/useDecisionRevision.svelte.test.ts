import { expect, test, vi } from "vitest";
import { useDecisionRevision } from "./useDecisionRevision.svelte";

const mocks = vi.hoisted(() => ({ useZeroQuery: vi.fn() }));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: mocks.useZeroQuery }));
vi.mock("@reintersect/zero", () => ({ queries: {} }));

test.each([
  { phase: "loading", currentDecisionId: "new-decision", status: "superseded" },
  { phase: "error", currentDecisionId: "new-decision", status: "superseded" },
  { phase: "missing", currentDecisionId: "new-decision", status: "superseded" },
  { phase: "complete", currentDecisionId: "new-decision", status: "superseded" },
  { phase: "complete", currentDecisionId: "old-decision", status: "current" },
  { phase: "error", currentDecisionId: null, status: "removed" },
  { phase: "missing", currentDecisionId: null, status: "removed" },
  { phase: "complete", currentDecisionId: null, status: "superseded" },
])("$status with successor $phase and current $currentDecisionId", (scenario) => {
  const decision = {
    id: "old-decision",
    postId: "post",
    createdAt: 100,
    post: { currentDecisionId: scenario.currentDecisionId },
  };
  const successor = scenario.phase === "complete" ? { createdAt: 200 } : undefined;

  mocks.useZeroQuery
    .mockReturnValueOnce({ current: decision, notFound: false, error: undefined })
    .mockReturnValueOnce({
      current: successor,
      notFound: scenario.phase === "missing",
      error: scenario.phase === "error" ? { message: "Query failed" } : undefined,
    });

  const revision = useDecisionRevision(() => ({
    decisionId: decision.id,
    postId: decision.postId,
    active: true,
  }));

  expect(revision.state).toEqual({
    kind: "ready",
    decision,
    currentDecisionId: scenario.currentDecisionId,
    status: scenario.status,
    supersededAt: scenario.status === "superseded" ? (successor?.createdAt ?? null) : null,
  });
});
