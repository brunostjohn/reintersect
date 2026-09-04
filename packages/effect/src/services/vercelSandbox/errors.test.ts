import { APIError, StreamError } from "@vercel/sandbox";
import { describe, expect, it } from "vitest";
import { toVercelSandboxError } from "./errors";

const apiFailure = (status: number, operation: string) =>
  toVercelSandboxError({
    error: new APIError(new Response("secret upstream body", { status }), {
      message: "secret upstream message",
    }),
    operation,
    resourceId: "sandbox",
  });

describe("toVercelSandboxError", () => {
  it("maps missing files without exposing the SDK cause", () => {
    const cause = Object.assign(new Error("secret=/workspace/token"), { code: "ENOENT" });
    const error = toVercelSandboxError({
      error: cause,
      operation: "filesystem.read",
      resourceId: "sandbox",
    });

    expect(error._tag).toBe("VercelSandboxFileNotFoundError");
    expect(error.message).toBe("The sandbox file was not found");
    expect(JSON.stringify(error)).not.toContain("/workspace/token");
  });

  it("uses a safe semantic fallback for unexpected causes", () => {
    const error = toVercelSandboxError({
      error: new Error("token=super-secret"),
      operation: "sandbox.create",
    });

    expect(error._tag).toBe("VercelSandboxOperationFailedError");
    expect(error.message).toBe("The Vercel sandbox operation failed");
    expect(JSON.stringify(error)).not.toContain("super-secret");
  });

  it.each([
    ["ENOTDIR", "VercelSandboxNotDirectoryError"],
    ["EACCES", "VercelSandboxPermissionDeniedError"],
    ["EPERM", "VercelSandboxPermissionDeniedError"],
  ])("maps filesystem %s without exposing the SDK cause", (code, tag) => {
    const cause = Object.assign(new Error("secret filesystem details"), { code });
    const error = toVercelSandboxError({
      error: cause,
      operation: "filesystem.read",
      resourceId: "sandbox",
    });

    expect(error._tag).toBe(tag);
    expect(JSON.stringify(error)).not.toContain("secret filesystem details");
  });

  it.each([
    [401, "sandbox.create", "VercelSandboxAuthenticationError"],
    [403, "filesystem.read", "VercelSandboxPermissionDeniedError"],
    [403, "sandbox.create", "VercelSandboxAccessDeniedError"],
    [404, "filesystem.read", "VercelSandboxFileNotFoundError"],
    [404, "command.get", "VercelSandboxCommandNotFoundError"],
    [404, "sandbox.get", "VercelSandboxNotFoundError"],
    [408, "sandbox.create", "VercelSandboxTimedOutError"],
    [504, "command.run", "VercelSandboxTimedOutError"],
    [409, "sandbox.start", "VercelSandboxConflictError"],
    [429, "sandbox.create", "VercelSandboxRateLimitedError"],
  ])("maps API status %s during %s without exposing the response", (status, operation, tag) => {
    const error = apiFailure(status, operation);

    expect(error._tag).toBe(tag);
    expect(JSON.stringify(error)).not.toContain("secret upstream");
  });

  it("falls back to the operation failure for unmapped API statuses", () => {
    expect(apiFailure(500, "sandbox.create")._tag).toBe("VercelSandboxOperationFailedError");
    expect(apiFailure(422, "sandbox.create")._tag).toBe("VercelSandboxOperationFailedError");
  });

  it("maps an early stream end to a stream interruption", () => {
    const error = toVercelSandboxError({
      error: new StreamError("stream_error", "secret stream details", "session-1"),
      operation: "command.run",
      resourceId: "command-1",
    });

    expect(error._tag).toBe("VercelSandboxStreamInterruptedError");
    expect(error.message).toBe("The sandbox command stream ended before the operation finished");
    expect(JSON.stringify(error)).not.toContain("secret stream details");
  });
});
