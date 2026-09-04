import { describe, expect, it } from "@effect/vitest";
import { SandboxStorageStageError, sandboxStorageAuthMode } from "./sandboxStorageAuth";

describe("sandboxStorageAuthMode", () => {
  it("uses direct credentials in local and deployed development", () => {
    expect(sandboxStorageAuthMode("local-dev", "development")).toBe("direct");
    expect(sandboxStorageAuthMode("dev", "production")).toBe("direct");
  });

  it("uses the credential proxy in staging and production", () => {
    expect(sandboxStorageAuthMode("staging", "production")).toBe("proxy");
    expect(sandboxStorageAuthMode("production", "production")).toBe("proxy");
  });

  it("fails closed for unknown deployed stages", () => {
    expect(() => sandboxStorageAuthMode("preview", "production")).toThrow(SandboxStorageStageError);
    expect(sandboxStorageAuthMode("unknown", "development")).toBe("disabled");
  });
});
