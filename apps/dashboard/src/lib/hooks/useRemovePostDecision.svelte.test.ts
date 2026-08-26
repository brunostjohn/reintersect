import type { MutatorResultDetails } from "@reintersect/database/zero";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRemovePostDecision } from "./useRemovePostDecision.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  remove: vi.fn((args: unknown) => args),
  standardErrorHandler: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { decision: { remove: mocks.remove } },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate: mocks.mutate }),
}));

vi.mock("$lib/utils", () => ({
  standardErrorHandler: mocks.standardErrorHandler,
}));

const options = {
  postId: "post-id",
  expectedDecisionId: "decision-id",
  expectedDecisionRunId: "run-id",
};

afterEach(() => {
  vi.clearAllMocks();
});

describe("useRemovePostDecision", () => {
  it("returns after optimistic success without awaiting the server", async () => {
    const server = Promise.withResolvers<MutatorResultDetails>();
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: server.promise,
    });

    const remove = useRemovePostDecision();

    await expect(remove(options)).resolves.toBe(true);
    expect(mocks.standardErrorHandler).not.toHaveBeenCalled();
  });

  it("shows an error toast when the server resolves with an error", async () => {
    const server = Promise.withResolvers<MutatorResultDetails>();
    const error = { type: "zero" as const, message: "Decision changed" };
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: server.promise,
    });

    const remove = useRemovePostDecision();
    await expect(remove(options)).resolves.toBe(true);

    server.resolve({ type: "error", error });
    await server.promise;

    await vi.waitFor(() =>
      expect(mocks.standardErrorHandler).toHaveBeenCalledWith(
        "Failed to remove the decision",
        error,
      ),
    );
  });
});
