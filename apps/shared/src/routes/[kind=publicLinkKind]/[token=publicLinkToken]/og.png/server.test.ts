import type { PublicLinkSegment } from "$lib/publicLinks/types";
import type { RequestHandler } from "./$types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBackendFetch, PUBLIC_LINK_FIXTURE_TOKENS } from "$lib/server/publicLinkWireFixture";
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

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const requestImage = (kind: PublicLinkSegment, token: string) =>
  GET({ params: { kind, token } } as unknown as RequestEvent);

const expectEmpty = async (response: Response, status: number) => {
  expect(response.status).toBe(status);
  expect(response.headers.get("content-type")).toBeNull();
  expect(response.headers.get("cache-control")).toBeNull();
  expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(fakeBackendFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("public link OG image route", () => {
  it("keeps the card for thirty days, revalidated on demand by the backend", () => {
    expect(config).toEqual({
      isr: {
        expiration: 2_592_000,
        bypassToken: env.static.SHARED_ISR_BYPASS_TOKEN,
        allowQuery: [],
      },
    });
  });

  it.each([
    ["post", PUBLIC_LINK_FIXTURE_TOKENS.post],
    ["decision", PUBLIC_LINK_FIXTURE_TOKENS.decision],
    ["chat", PUBLIC_LINK_FIXTURE_TOKENS.chat],
    ["passport", PUBLIC_LINK_FIXTURE_TOKENS.passport],
    ["story", PUBLIC_LINK_FIXTURE_TOKENS.story],
  ] as const)("renders a %s link as a 1200 by 630 PNG kept for a day", async (kind, token) => {
    const response = await requestImage(kind, token);
    const png = new Uint8Array(await response.arrayBuffer());
    const header = new DataView(png.buffer);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
    expect([...png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
    expect([header.getUint32(16), header.getUint32(20)]).toEqual([1200, 630]);
  });

  it("answers an empty 404 for a stopped, rotated or unknown link", async () => {
    await expectEmpty(await requestImage("post", PUBLIC_LINK_FIXTURE_TOKENS.missing), 404);
  });

  it("answers an empty 404 when a chat's token is opened under another kind", async () => {
    await expectEmpty(await requestImage("post", PUBLIC_LINK_FIXTURE_TOKENS.chat), 404);
  });

  it.each([
    PUBLIC_LINK_FIXTURE_TOKENS.unavailable,
    PUBLIC_LINK_FIXTURE_TOKENS.rateLimited,
    PUBLIC_LINK_FIXTURE_TOKENS.unreachable,
  ])("answers an empty 503 that ISR won't keep for %s", async (token) => {
    await expectEmpty(await requestImage("decision", token), 503);
  });
});
