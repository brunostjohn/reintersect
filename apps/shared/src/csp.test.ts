import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { rootSubdomainFor } from "@reintersect/effect/clientUtils";
import { afterEach, describe, expect, it, vi } from "vitest";

const APP_TEMPLATE = readFileSync(new URL("./app.html", import.meta.url), "utf8");

const inlineScriptHashes = () =>
  Array.from(
    APP_TEMPLATE.matchAll(/<script>([\s\S]*?)<\/script>/gu),
    ([, script]) =>
      `sha256-${createHash("sha256")
        .update(script ?? "")
        .digest("base64")}`,
  );

const scriptSources = async () => {
  vi.resetModules();

  const { default: config } = await import("#svelte-config");

  return config.kit?.csp?.directives?.["script-src"];
};

const connectSources = async (deploymentEnvironment: string | undefined) => {
  vi.resetModules();
  vi.stubEnv("APP_DEPLOYMENT_ENV", deploymentEnvironment);

  const { default: config } = await import("#svelte-config");

  return config.kit?.csp?.directives?.["connect-src"];
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("share app CSP", () => {
  it.each(["dev", "production"])(
    "lets the %s deployment's browser reach its backend",
    async (stage) => {
      await expect(connectSources(stage)).resolves.toEqual([
        "self",
        rootSubdomainFor("api", stage),
      ]);
    },
  );

  it("stays same-origin when undeployed, where the dev proxy serves the backend", async () => {
    await expect(connectSources(undefined)).resolves.toEqual(["self"]);
  });

  it("hashes the template's theme script", async () => {
    const hashes = inlineScriptHashes();

    expect(hashes).toHaveLength(1);
    await expect(scriptSources()).resolves.toEqual(["self", ...hashes]);
  });
});
