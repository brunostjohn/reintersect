import type { RequestHandler } from "./$types";
import { describe, expect, it, vi } from "vitest";
import { GET, prerender } from "./+server";

vi.mock("$app/server", async () => {
  const font = await import("@fontsource/geist/files/geist-latin-400-normal.woff?inline");
  const data = await (await fetch(font.default)).arrayBuffer();

  return { read: () => new Response(data) };
});

type RequestEvent = Parameters<RequestHandler>[0];

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("still being written recap OG image", () => {
  it("is rendered once at build time", () => {
    expect(prerender).toBe(true);
  });

  it("renders a 1200 by 630 PNG", async () => {
    const response = await GET({} as RequestEvent);
    const png = new Uint8Array(await response.arrayBuffer());
    const header = new DataView(png.buffer);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect([...png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
    expect(header.getUint32(16)).toBe(1200);
    expect(header.getUint32(20)).toBe(630);
  });
});
