import type { Handle, RequestEvent } from "@sveltejs/kit";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const environment = vi.hoisted(() => ({ dev: false }));
vi.mock("$app/environment", () => environment);

const shell = readFileSync(new URL("./app.html", import.meta.url), "utf8");
const resolve = vi.fn<Parameters<Handle>[0]["resolve"]>(
  async (_event, options) =>
    new Response((await options?.transformPageChunk?.({ html: shell, done: true })) ?? shell),
);

beforeEach(() => {
  vi.resetModules();
  environment.dev = false;
  vi.stubEnv("APP_DEPLOYMENT_ENV", "production");
  vi.stubEnv("VITE_PLAYWRIGHT", "false");
  vi.stubEnv("VITE_SANDBOX_PREVIEW", "false");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("initial document connection hints", () => {
  it.each([
    ["production", "https://api.reintersect.com", "https://apollo.cdn.reintersect.com"],
    [
      "dev",
      "https://dev.api-internal.corp.reintersect.com",
      "https://dev.apollo.cdn-internal.corp.reintersect.com",
    ],
  ])("adds %s hints before the SPA head placeholder", async (stage, api, cdn) => {
    vi.stubEnv("APP_DEPLOYMENT_ENV", stage);
    const { handle } = await import("./hooks.server");
    const response = await handle({ event: {} as RequestEvent, resolve });
    const html = await response.text();

    expect(html).toContain(`<link rel="preconnect" href="${api}" crossorigin="use-credentials">`);
    expect(html).toContain(`<link rel="preconnect" href="${cdn}" crossorigin="anonymous">`);
    expect(html).toContain(`<link rel="dns-prefetch" href="${api}">`);
    expect(html).toContain(`<link rel="dns-prefetch" href="${cdn}">`);
    expect(html.indexOf('rel="preconnect"')).toBeLessThan(html.indexOf("%sveltekit.head%"));
  });

  it.each(["local", "undeployed", "playwright", "sandbox"])("skips %s builds", async (mode) => {
    environment.dev = mode === "local";
    if (mode === "undeployed") vi.stubEnv("APP_DEPLOYMENT_ENV", "undeployed");
    if (mode === "playwright") vi.stubEnv("VITE_PLAYWRIGHT", "true");
    if (mode === "sandbox") vi.stubEnv("VITE_SANDBOX_PREVIEW", "true");
    const { handle } = await import("./hooks.server");
    const response = await handle({ event: {} as RequestEvent, resolve });

    expect(await response.text()).toBe(shell);
    expect(resolve.mock.calls[0]?.[1]).toBeUndefined();
  });
});
