import { captureException } from "@sentry/sveltekit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportZeroMutationError } from "./zeroMutationErrors";

vi.mock("@sentry/sveltekit", () => ({ captureException: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe("reportZeroMutationError", () => {
  it.each(["client", "server", "lifecycle"] as const)("names and groups the %s phase", (phase) => {
    const error = { type: "app", message: "Not allowed", details: { _tag: "NotAllowedException" } };
    reportZeroMutationError({ error, mutatorName: "comment.create", phase });

    expect(captureException).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "ZeroMutationError",
        message: `comment.create [${phase}]: Not allowed`,
        cause: error,
      }),
      expect.objectContaining({
        level: "error",
        extra: { mutationError: error },
        tags: {
          mutatorName: "comment.create",
          mutationPhase: phase,
          mutationErrorType: "app",
          mutationErrorName: "NotAllowedException",
        },
        fingerprint: [
          "zero-mutation",
          "comment.create",
          phase,
          "app",
          "NotAllowedException",
          "Not allowed",
        ],
      }),
    );
  });

  it.each([
    "Connection closed because tab was hidden",
    "Zero was explicitly closed by calling zero.close()",
  ])("filters only the Zero lifecycle closure: %s", (message) => {
    reportZeroMutationError({
      error: { type: "zero", message },
      mutatorName: "home.lookedAt",
      phase: "server",
    });
    expect(captureException).not.toHaveBeenCalled();

    reportZeroMutationError({
      error: { type: "app", message },
      mutatorName: "home.lookedAt",
      phase: "server",
    });
    expect(captureException).toHaveBeenCalledOnce();
  });

  it.each([
    ["Zero was unable to connect for 60 seconds and was disconnected", "warning"],
    ["Expected IndexedDB not found: database", "error"],
    ['The "ConnectReplica"."slackTs" column does not exist', "error"],
    ["Unrecognized Zero failure", "error"],
  ])("keeps %s observable at %s level", (message, level) => {
    reportZeroMutationError({
      error: { type: "zero", message },
      mutatorName: "circleChat.markRead",
      phase: "client",
    });
    expect(captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ level }),
    );
  });

  it.each(["zero", "app"])(
    "groups %s missing IndexedDB failures across database identities",
    (type) => {
      for (const database of ["user-one-cache", "user-two-cache"]) {
        reportZeroMutationError({
          error: { type, message: `Expected IndexedDB not found: ${database}` },
          mutatorName: "home.lookedAt",
          phase: "client",
        });
      }

      const { calls } = vi.mocked(captureException).mock;
      expect(calls[0]?.[1]).toEqual(
        expect.objectContaining({
          fingerprint: [
            "zero-mutation",
            "home.lookedAt",
            "client",
            type,
            type,
            "Expected IndexedDB not found",
          ],
        }),
      );
      expect(calls[1]?.[1]).toEqual(
        expect.objectContaining({
          fingerprint: [
            "zero-mutation",
            "home.lookedAt",
            "client",
            type,
            type,
            "Expected IndexedDB not found",
          ],
        }),
      );
      expect(calls[0]?.[0]).toHaveProperty(
        "message",
        "home.lookedAt [client]: Expected IndexedDB not found: user-one-cache",
      );
      expect(calls[1]?.[0]).toHaveProperty(
        "message",
        "home.lookedAt [client]: Expected IndexedDB not found: user-two-cache",
      );
    },
  );

  it("preserves native lifecycle errors", () => {
    const error = new TypeError("Callback failed");
    reportZeroMutationError({ error, mutatorName: "comment.create", phase: "lifecycle" });
    expect(captureException).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "comment.create [lifecycle]: Callback failed",
        cause: error,
      }),
      expect.objectContaining({
        tags: expect.objectContaining({ mutationErrorName: "TypeError" }),
      }),
    );
  });
});
