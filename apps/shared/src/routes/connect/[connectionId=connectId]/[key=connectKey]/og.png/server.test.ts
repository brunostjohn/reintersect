import type { RequestHandler } from "./$types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONNECT_FIXTURE_IDS, fakeConnectBackendFetch } from "$lib/server/connectOgWireFixture";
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

const requestImage = (key: string) =>
  GET({
    params: { connectionId: CONNECT_FIXTURE_IDS.connectionId, key },
  } as unknown as RequestEvent);

const pngOf = async (response: Response) => {
  const png = new Uint8Array(await response.arrayBuffer());
  const header = new DataView(png.buffer);

  return {
    signature: [...png.slice(0, 8)],
    width: header.getUint32(16),
    height: header.getUint32(20),
  };
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(fakeConnectBackendFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("connect circle OG image route", () => {
  it("is never cached at the edge, because the key is a bearer secret", () => {
    expect(config).toEqual({ isr: false });
  });

  it.each([
    { name: "the generic sign-in card", key: CONNECT_FIXTURE_IDS.key },
    { name: "the link state card for a rotated key", key: CONNECT_FIXTURE_IDS.rotatedKey },
  ])("renders $name as a 1200 by 630 PNG kept privately for five minutes", async ({ key }) => {
    const response = await requestImage(key);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    expect(await pngOf(response)).toEqual({
      signature: PNG_SIGNATURE,
      width: 1200,
      height: 630,
    });
  });

  it("answers an empty 503 when the backend is down", async () => {
    const response = await requestImage(CONNECT_FIXTURE_IDS.downKey);

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBeNull();
    expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
  });
});
