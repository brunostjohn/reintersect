import type { MutatorResultDetails } from "@reintersect/database/zero";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStartPostDecision } from "./useStartPostDecision.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  decide: vi.fn((args: unknown) => args),
  createId: vi.fn(),
  standardErrorHandler: vi.fn(),
  capture: vi.fn(),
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

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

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
      teamId: "team-id",
      source: "reply_menu",
      isUpdate: true,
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
    expect(mocks.capture).toHaveBeenCalledWith("decision_request_submitted", {
      post_id: "post-id",
      target_circle_id: "team-id",
      source: "reply_menu",
      mode: "reply_and_resolve",
      has_resolution_note: false,
      is_update: true,
    });
  });

  it("reports a retry of an existing decision with its resolution note", async () => {
    const server = Promise.withResolvers<MutatorResultDetails>();
    mocks.mutate.mockReturnValue({
      client: Promise.resolve({ type: "success" }),
      server: server.promise,
    });

    const start = useStartPostDecision();
    await start({
      postId: "post-id",
      teamId: "team-id",
      source: "retry",
      isUpdate: true,
      mode: "resolve",
      resolutionNote: { type: "doc" },
    });

    expect(mocks.capture).toHaveBeenCalledWith("decision_request_submitted", {
      post_id: "post-id",
      target_circle_id: "team-id",
      source: "retry",
      mode: "retry",
      has_resolution_note: true,
      is_update: true,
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
    await expect(
      start({
        postId: "post-id",
        teamId: "team-id",
        source: "resolve_dialog",
        isUpdate: false,
        mode: "resolve",
      }),
    ).resolves.toBe(true);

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
