import type { MutatorResultDetails } from "@reintersect/database/zero";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStartPostDecision } from "./useStartPostDecision.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  decide: vi.fn((args: unknown) => args),
  createId: vi.fn(),
  standardErrorHandler: vi.fn(),
}));

vi.mock("@paralleldrive/cuid2", () => ({
  createId: mocks.createId,
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { decision: { decide: mocks.decide } },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: mocks.mutate }),
}));

vi.mock("$lib/utils", () => ({
  standardErrorHandler: mocks.standardErrorHandler,
}));

beforeEach(() => {
  mocks.createId.mockReturnValueOnce("run-id").mockReturnValueOnce("decision-id");
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("useStartPostDecision", () => {
  it("returns after optimistic success and preserves reply resolution intent", async () => {
    const server = Promise.withResolvers<MutatorResultDetails>();
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: server.promise,
    });

    const start = useStartPostDecision();
    const result = await start({
      postId: "post-id",
      mode: "reply_and_resolve",
      replyId: "reply-id",
    });

    expect(result).toBe(true);
    expect(mocks.decide).toHaveBeenCalledWith({
      postId: "post-id",
      decisionRunId: "run-id",
      resultDecisionId: "decision-id",
      anchorReplyId: "reply-id",
      resolutionNote: null,
    });
  });

  it("reports authoritative failure in the background", async () => {
    const server = Promise.withResolvers<MutatorResultDetails>();
    const error = { type: "zero" as const, message: "Decision changed" };
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: server.promise,
    });

    const start = useStartPostDecision();
    await expect(start({ postId: "post-id", mode: "resolve" })).resolves.toBe(true);

    server.resolve({ type: "error", error });
    await server.promise;

    await vi.waitFor(() =>
      expect(mocks.standardErrorHandler).toHaveBeenCalledWith(
        "Failed to start the decision",
        error,
      ),
    );
  });
});
