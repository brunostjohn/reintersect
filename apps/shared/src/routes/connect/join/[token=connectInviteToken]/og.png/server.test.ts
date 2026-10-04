import type { RequestHandler } from "./$types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONNECT_FIXTURE_INVITES, fakeConnectBackendFetch } from "$lib/server/connectOgWireFixture";
import { config, GET } from "./+server";

vi.mock("$env/static/private", () => ({ APP_DEPLOYMENT_ENV: "", CI: "", VERCEL: "" }));

vi.mock("$env/dynamic/private", () => ({ env: { APP_DEPLOYMENT_ENV: "dev" } }));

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

const requestImage = (token: string) => GET({ params: { token } } as unknown as RequestEvent);

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(fakeConnectBackendFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("connect invite OG image route", () => {
  it("is never cached at the edge, because the token is a bearer secret", () => {
    expect(config).toEqual({ isr: false });
  });

  it.each([
    CONNECT_FIXTURE_INVITES.open,
    CONNECT_FIXTURE_INVITES.consumed,
    CONNECT_FIXTURE_INVITES.expired,
    CONNECT_FIXTURE_INVITES.unknown,
  ])("renders a private 1200 by 630 PNG for %s, never a 404", async (token) => {
    const response = await requestImage(token);
    const png = new Uint8Array(await response.arrayBuffer());
    const header = new DataView(png.buffer);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    expect([...png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
    expect([header.getUint32(16), header.getUint32(20)]).toEqual([1200, 630]);
  });

  it("answers an empty 503 when the backend is down", async () => {
    const response = await requestImage(CONNECT_FIXTURE_INVITES.down);

    expect(response.status).toBe(503);
    expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
  });
});
