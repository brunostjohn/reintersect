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

const backend = vi.fn(fakeConnectBackendFetch);

interface ImageRequestOptions {
  readonly key?: string;
  readonly postId?: string;
  readonly search?: string;
}

const requestImage = ({
  key = CONNECT_FIXTURE_IDS.key,
  postId = CONNECT_FIXTURE_IDS.postId,
  search = "",
}: ImageRequestOptions) =>
  GET({
    params: { connectionId: CONNECT_FIXTURE_IDS.connectionId, key, postId },
    url: new URL(`https://shared.example.com/connect/c/og.png${search}`),
  } as unknown as RequestEvent);

const repliesRequests = () =>
  backend.mock.calls.filter(([input]) =>
    new URL(input instanceof Request ? input.url : input).pathname.endsWith("/replies"),
  );

beforeEach(() => {
  backend.mockClear();
  vi.stubGlobal("fetch", backend);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("connect conversation OG image route", () => {
  it("is never cached at the edge, because the key is a bearer secret", () => {
    expect(config).toEqual({ isr: false });
  });

  it.each([
    { name: "the conversation card", options: {} },
    { name: "a reply permalink", options: { search: `?reply=${CONNECT_FIXTURE_IDS.replyId}` } },
    { name: "a missing conversation", options: { postId: CONNECT_FIXTURE_IDS.missingPostId } },
    { name: "a rotated key", options: { key: CONNECT_FIXTURE_IDS.rotatedKey } },
  ])("renders $name as a private 1200 by 630 PNG", async ({ options }) => {
    const response = await requestImage(options);
    const png = new Uint8Array(await response.arrayBuffer());
    const header = new DataView(png.buffer);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, max-age=300");
    expect([...png.slice(0, 8)]).toEqual(PNG_SIGNATURE);
    expect([header.getUint32(16), header.getUint32(20)]).toEqual([1200, 630]);
  });

  it("asks for the reply only when ?reply= is a well formed id", async () => {
    await requestImage({ search: "?reply=not%20an%20id" });

    expect(repliesRequests()).toHaveLength(0);

    await requestImage({ search: `?reply=${CONNECT_FIXTURE_IDS.replyId}` });

    expect(repliesRequests()).toHaveLength(1);
  });

  it("answers an empty 503 when the backend is down", async () => {
    const response = await requestImage({ key: CONNECT_FIXTURE_IDS.downKey });

    expect(response.status).toBe(503);
    expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
  });
});
