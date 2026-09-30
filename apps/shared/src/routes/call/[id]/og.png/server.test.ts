import type { RequestHandler } from "./$types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIXTURE_ISR_BYPASS_TOKEN,
  FIXTURE_TOKENS,
  fakeBackendFetch,
} from "$lib/server/recapWireFixture";
import { config, GET } from "./+server";

const env = vi.hoisted(() => ({
  static: {
    APP_DEPLOYMENT_ENV: "",
    CI: "",
    VERCEL: "",
    SHARED_ISR_BYPASS_TOKEN: "b7c1d4e9f2a8b3c6d0e5f1a7b2c8d4e9",
  },
  private: { APP_DEPLOYMENT_ENV: "dev" },
}));

vi.mock("$env/static/private", () => env.static);

vi.mock("$env/dynamic/private", () => ({ env: env.private }));

vi.mock("$lib/server/ogEmoji", async () => {
  const { Effect, Option } = await import("effect");

  return { loadOgEmojiFont: Effect.succeed({ ppem: 64, image: () => Option.none() }) };
});

vi.mock("$app/server", async () => {
  const font = await import("@fontsource/geist/files/geist-latin-400-normal.woff?inline");
  const data = await (await fetch(font.default)).arrayBuffer();

  return { read: () => new Response(data) };
});

type RequestEvent = Parameters<RequestHandler>[0];

const requestImage = (token: string) => GET({ params: { id: token } } as unknown as RequestEvent);

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(fakeBackendFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("recap OG image route", () => {
  it("keeps the card for thirty days, revalidated on demand by the backend", () => {
    expect(config).toEqual({
      isr: { expiration: 2_592_000, bypassToken: FIXTURE_ISR_BYPASS_TOKEN, allowQuery: [] },
    });
  });

  it("renders a 1200 by 630 PNG that browsers and unfurlers may keep for a day", async () => {
    const response = await requestImage(FIXTURE_TOKENS.shared);
    const png = new Uint8Array(await response.arrayBuffer());
    const header = new DataView(png.buffer);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
    expect([...png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
    expect(header.getUint32(16)).toBe(1200);
    expect(header.getUint32(20)).toBe(630);
  });

  it("returns 404 without an image for an unknown or unshared token", async () => {
    const response = await requestImage(FIXTURE_TOKENS.unknown);

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toBeNull();
    expect(response.headers.get("cache-control")).toBeNull();
    expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
  });

  it.each([FIXTURE_TOKENS.notReady, FIXTURE_TOKENS.down])(
    "returns an empty 503 that ISR won't keep for %s",
    async (token) => {
      const response = await requestImage(token);

      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBeNull();
      expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
    },
  );
});
