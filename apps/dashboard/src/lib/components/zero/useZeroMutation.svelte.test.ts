import type { ZeroMutationErrorNotifier } from "@reintersect/zero-svelte";
import { m } from "@reintersect/copy/messages";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createUseZeroMutation: vi.fn<(notify: ZeroMutationErrorNotifier) => void>(),
  toastError: vi.fn(),
}));

vi.mock("@reintersect/zero-svelte", () => ({
  createUseZeroMutation: mocks.createUseZeroMutation,
}));
vi.mock("svelte-sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("$lib/utils", () => ({ dev: false }));

await import("./useZeroMutation.svelte");

const [[notify]] = mocks.createUseZeroMutation.mock.calls;

describe("mutation error toast", () => {
  beforeEach(() => mocks.toastError.mockClear());

  it("shows recognized validation messages in production", () => {
    const message = "The quoted text has changed. Select it again.";

    notify({
      mutatorName: "comment.create",
      phase: "server",
      errorMessage: "Failed to send reply",
      error: {
        type: "app",
        message,
        details: { _tag: "InvalidArgumentException", argumentName: "content", message },
      },
    });

    expect(mocks.toastError).toHaveBeenCalledWith("Failed to send reply", {
      description: message,
    });
  });

  it.each([
    { type: "app", message: "private server error" },
    {
      type: "app",
      message: "private server error",
      details: { _tag: "InternalServerError", message: "private server error" },
    },
    { type: "zero", message: "private sync error" },
  ])("keeps unrecognized failures generic", (error) => {
    notify({
      mutatorName: "comment.create",
      phase: "server",
      errorMessage: "Failed to send reply",
      error,
    });

    expect(mocks.toastError).toHaveBeenCalledWith("Failed to send reply", {
      description: m.common_feedback_try_again_sentence(),
    });
  });
});
