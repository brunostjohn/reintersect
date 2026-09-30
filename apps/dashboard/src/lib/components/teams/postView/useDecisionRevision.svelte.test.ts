import { expect, test, vi } from "vitest";
import { useDecisionRevision } from "./useDecisionRevision.svelte";

const mocks = vi.hoisted(() => ({
  useZeroQuery: vi.fn(),
  byId: vi.fn((args) => ({ name: "decisions.byId", args })),
  nextForPost: vi.fn((args) => ({ name: "decisions.nextForPost", args })),
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: mocks.useZeroQuery }));
vi.mock("@reintersect/zero", () => ({
  queries: { decisions: { byId: mocks.byId, nextForPost: mocks.nextForPost } },
}));

test.each([
  { phase: "loading", currentDecisionId: "new-decision", status: "superseded" },
  { phase: "error", currentDecisionId: "new-decision", status: "superseded" },
  { phase: "missing", currentDecisionId: "new-decision", status: "superseded" },
  { phase: "complete", currentDecisionId: "new-decision", status: "superseded" },
  { phase: "complete", currentDecisionId: "old-decision", status: "current" },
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

test.each([
  { error: undefined, notFound: false, kind: "loading" },
  { error: undefined, notFound: true, stale: true, kind: "loading" },
  { error: undefined, current: { createdAt: 200 }, stale: true, kind: "loading" },
  { error: { message: "Query failed" }, notFound: false, kind: "error" },
])("does not call a revision removed before successor absence is confirmed: $kind", (successor) => {
  mocks.useZeroQuery
    .mockReturnValueOnce({
      current: { id: "old", postId: "post", createdAt: 100, post: { currentDecisionId: null } },
    })
    .mockReturnValueOnce(successor);

  const revision = useDecisionRevision(() => ({ decisionId: "old", postId: "post", active: true }));

  expect(revision.state).toEqual({ kind: successor.kind });
});

test("keeps a revision loading while its owning post relation is missing", () => {
  mocks.useZeroQuery
    .mockReturnValueOnce({ current: { id: "old", postId: "post", createdAt: 100 } })
    .mockReturnValueOnce({});

  const revision = useDecisionRevision(() => ({ decisionId: "old", postId: "post", active: true }));

  expect(revision.state).toEqual({ kind: "loading" });
});

test("loads only the selected revision and requests a successor only while viewing an older revision", () => {
  const options = $state({ decisionId: "old", postId: "post", active: false });
  const row = $state({
    current: {
      id: "old",
      postId: "post",
      createdAt: 100,
      post: { currentDecisionId: "old" },
    },
  });
  mocks.useZeroQuery.mockClear().mockReturnValueOnce(row).mockReturnValueOnce({});
  useDecisionRevision(() => options);
  const [revisionQuery, successorQuery] = mocks.useZeroQuery.mock.calls.map(
    ([getQuery]) => getQuery,
  );

  expect(revisionQuery()).toBeUndefined();
  expect(successorQuery()).toBeUndefined();

  options.active = true;
  expect(revisionQuery()).toEqual({
    name: "decisions.byId",
    args: { decisionId: "old", postId: "post" },
  });
  expect(successorQuery()).toBeUndefined();
  expect(mocks.useZeroQuery.mock.calls[0][1]).toEqual({ ttl: "5m" });

  row.current.post.currentDecisionId = "new";
  expect(successorQuery()).toEqual({
    name: "decisions.nextForPost",
    args: { postId: "post", createdAfter: 100 },
  });

  options.active = false;
  expect(revisionQuery()).toBeUndefined();
  expect(successorQuery()).toBeUndefined();
});
