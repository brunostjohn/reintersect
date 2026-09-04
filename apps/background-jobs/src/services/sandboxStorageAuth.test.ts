import { describe, expect, it } from "@effect/vitest";
import { SandboxStorageStageError, sandboxStorageAuthMode } from "./sandboxStorageAuth";

describe("sandboxStorageAuthMode", () => {
  it("uses direct credentials only in local development", () => {
    expect(sandboxStorageAuthMode("local-dev", "development")).toBe("direct");
    expect(sandboxStorageAuthMode("dev", "development")).toBe("direct");
  });

  it("uses the credential proxy in local development when its URL is configured", () => {
    expect(sandboxStorageAuthMode("local-dev", "development", "https://example.ngrok.app")).toBe(
      "proxy",
    );
    expect(sandboxStorageAuthMode("dev", "development", "https://example.ngrok.app")).toBe("proxy");
  });

  it("uses the credential proxy in deployed environments", () => {
    expect(sandboxStorageAuthMode("dev", "production")).toBe("proxy");
    expect(sandboxStorageAuthMode("staging", "production")).toBe("proxy");
    expect(sandboxStorageAuthMode("production", "production")).toBe("proxy");
  });

  it("fails closed for unknown deployed stages", () => {
    expect(() => sandboxStorageAuthMode("preview", "production")).toThrow(SandboxStorageStageError);
    expect(sandboxStorageAuthMode("unknown", "development")).toBe("disabled");
    expect(sandboxStorageAuthMode("dev", "test")).toBe("disabled");
  });
});
