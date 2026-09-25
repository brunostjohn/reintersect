import { afterEach, describe, expect, it, vi } from "vitest";
import { BUILD_IDENTITY, buildScopedKey } from "./buildScope";

describe("buildScopedKey", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("appends the build identity to the prefix", () => {
    expect(buildScopedKey("reintersect::{cache}")).toBe(`reintersect::{cache}::${BUILD_IDENTITY}`);
  });

  it("keeps the build identity stable within a process", () => {
    expect(buildScopedKey("reintersect::{cache}")).toBe(buildScopedKey("reintersect::{cache}"));
    expect(BUILD_IDENTITY).not.toBe("");
  });

  it("separates keys for different prefixes", () => {
    expect(buildScopedKey("reintersect::{first}")).not.toBe(
      buildScopedKey("reintersect::{second}"),
    );
  });

  it("prefers the Railway commit sha over other identities", async () => {
    vi.stubEnv("RAILWAY_GIT_COMMIT_SHA", "railway-sha");
    vi.resetModules();

    const scope = await import("./buildScope");

    expect(scope.BUILD_IDENTITY).toBe("railway-sha");
    expect(scope.buildScopedKey("reintersect::{cache}")).toBe("reintersect::{cache}::railway-sha");
  });
});
