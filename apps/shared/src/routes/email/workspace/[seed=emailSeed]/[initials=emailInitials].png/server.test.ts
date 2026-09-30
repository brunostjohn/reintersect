import type { RequestHandler } from "./$types";
import { describe, expect, it, vi } from "vitest";
import { config, GET } from "./+server";

const env = vi.hoisted(() => ({
  APP_DEPLOYMENT_ENV: "",
  CI: "",
  VERCEL: "",
  SHARED_ISR_BYPASS_TOKEN: "b7c1d4e9f2a8b3c6d0e5f1a7b2c8d4e9",
}));

vi.mock("$env/static/private", () => env);

vi.mock("$app/server", async () => {
  const font = await import("@fontsource/geist/files/geist-latin-600-normal.woff?inline");
  const data = await (await fetch(font.default)).arrayBuffer();

  return { read: () => new Response(data) };
});

type RequestEvent = Parameters<RequestHandler>[0];

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const requestTile = async (seed: string, initials: string) => {
  const response = await GET({ params: { seed, initials } } as unknown as RequestEvent);

  return { response, png: new Uint8Array(await response.arrayBuffer()) };
};

describe("email workspace tile route", () => {
  it("keeps each tile at the edge like the faces", () => {
    expect(config).toEqual({
      isr: { expiration: 2_592_000, bypassToken: env.SHARED_ISR_BYPASS_TOKEN, allowQuery: [] },
    });
  });

  it("renders a 96 pixel square PNG that inboxes may keep forever", async () => {
    const { response, png } = await requestTile("cm8northwind00001", "NO");
    const header = new DataView(png.buffer);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect([...png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
    expect(header.getUint32(16)).toBe(96);
    expect(header.getUint32(20)).toBe(96);
  });

  it("draws the same tile for the same workspace and a different one for another", async () => {
    const first = await requestTile("cm8northwind00001", "NO");
    const again = await requestTile("cm8northwind00001", "NO");
    const other = await requestTile("cm8acme0workspace1", "NO");

    expect(again.png).toEqual(first.png);
    expect(other.png).not.toEqual(first.png);
  });
});
