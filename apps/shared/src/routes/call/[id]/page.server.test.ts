import type { PageServerLoad } from "./$types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIXTURE_ISR_BYPASS_TOKEN,
  FIXTURE_SHARED_ORIGIN,
  FIXTURE_TOKENS,
} from "$lib/server/recapWireFixture";
import { config, load } from "./+page.server";

const env = vi.hoisted(() => ({
  static: {
    APP_DEPLOYMENT_ENV: "",
    CI: "",
    VERCEL: "",
    SHARED_ISR_BYPASS_TOKEN: "b7c1d4e9f2a8b3c6d0e5f1a7b2c8d4e9",
  },
  private: { APP_DEPLOYMENT_ENV: "dev" } as Record<string, string>,
}));

vi.mock("$env/static/private", () => env.static);

vi.mock("$env/dynamic/private", () => ({ env: env.private }));

type LoadEvent = Parameters<PageServerLoad>[0];

const requestUrl = () => ({
  origin: "https://shared-git-preview.vercel.app",
  get search(): string {
    throw new Error("The recap load must not read the query string");
  },
  get searchParams(): URLSearchParams {
    throw new Error("The recap load must not read the query string");
  },
});

const loadRecap = (token: string) =>
  load({ params: { id: token }, url: requestUrl() } as unknown as LoadEvent);

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete env.private.APOLLO_ORIGIN;
  env.private.APP_DEPLOYMENT_ENV = "dev";
});

describe("shared recap ISR config", () => {
  it("caches one page per path for two hours with on-demand revalidation", () => {
    expect(config).toEqual({
      isr: { expiration: 7200, bypassToken: FIXTURE_ISR_BYPASS_TOKEN, allowQuery: [] },
    });
  });
});

describe("shared recap server load", () => {
  it("gives the page its own origin, permalink and image origin from the deployment", async () => {
    await expect(loadRecap(FIXTURE_TOKENS.shared)).resolves.toEqual({
      shareOrigin: FIXTURE_SHARED_ORIGIN,
      pageUrl: `${FIXTURE_SHARED_ORIGIN}/call/${FIXTURE_TOKENS.shared}`,
      imagesOrigin: "https://dev.apollo.cdn-internal.corp.reintersect.com",
    });
  });

  it("serves production images from the public CDN", async () => {
    env.private.APP_DEPLOYMENT_ENV = "production";

    await expect(loadRecap(FIXTURE_TOKENS.shared)).resolves.toMatchObject({
      imagesOrigin: "https://apollo.cdn.reintersect.com",
    });
  });

  it("prefers an explicit image origin over the deployment's", async () => {
    env.private.APOLLO_ORIGIN = "https://apollo.cdn.test";

    await expect(loadRecap(FIXTURE_TOKENS.shared)).resolves.toMatchObject({
      imagesOrigin: "https://apollo.cdn.test",
    });
  });

  it("reads nothing from the backend and never reads the query string", async () => {
    await loadRecap(FIXTURE_TOKENS.unknown);

    expect(fetch).not.toHaveBeenCalled();
  });
});
