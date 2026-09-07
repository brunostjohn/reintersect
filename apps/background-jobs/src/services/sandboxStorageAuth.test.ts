import { describe, expect, it } from "@effect/vitest";
import { SandboxStorageStageError, sandboxStorageAuthMode } from "./sandboxStorageAuth";

describe("sandboxStorageAuthMode", () => {
  it("uses the same direct authentication in local and deployed environments", () => {
    expect(sandboxStorageAuthMode("local-dev", "development")).toBe("direct");
    expect(sandboxStorageAuthMode("dev", "development")).toBe("direct");
    expect(sandboxStorageAuthMode("dev", "production")).toBe("direct");
    expect(sandboxStorageAuthMode("staging", "production")).toBe("direct");
    expect(sandboxStorageAuthMode("production", "production")).toBe("direct");
  });

  it("fails closed for unknown deployed stages", () => {
    expect(() => sandboxStorageAuthMode("preview", "production")).toThrow(SandboxStorageStageError);
    expect(sandboxStorageAuthMode("unknown", "development")).toBe("disabled");
    expect(sandboxStorageAuthMode("dev", "test")).toBe("disabled");
  });
});
