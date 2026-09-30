import type { RequestHandler } from "./$types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeRsvpBackendFetch,
  RSVP_FIXTURE_API_ORIGIN,
  RSVP_FIXTURE_ICS,
  RSVP_FIXTURE_TOKENS,
} from "$lib/server/rsvpWireFixture";
import { GET } from "./+server";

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

type RequestEvent = Parameters<RequestHandler>[0];

const requestInvite = (token: string) => GET({ params: { token } } as unknown as RequestEvent);

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(fakeRsvpBackendFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RSVP calendar invite", () => {
  it("passes the backend's invite through, never cached", async () => {
    const response = await requestInvite(RSVP_FIXTURE_TOKENS.open);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(RSVP_FIXTURE_ICS);
    expect(Object.fromEntries(response.headers)).toEqual({
      "content-type": "text/calendar; charset=utf-8; method=REQUEST",
      "content-disposition": 'attachment; filename="invite.ics"',
      "cache-control": "no-store",
    });
    expect(vi.mocked(fetch).mock.calls.map(([input]) => String(input))).toEqual([
      `${RSVP_FIXTURE_API_ORIGIN}/call-rsvp/${RSVP_FIXTURE_TOKENS.open}/invite.ics`,
    ]);
  });

  it("answers an unknown invite with an empty 404", async () => {
    const response = await requestInvite(RSVP_FIXTURE_TOKENS.unknown);

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
  });

  it("answers an empty 503 when the backend fails", async () => {
    const response = await requestInvite(RSVP_FIXTURE_TOKENS.down);

    expect(response.status).toBe(503);
    expect(await response.arrayBuffer()).toHaveProperty("byteLength", 0);
  });
});
