import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeRsvpBackendFetch,
  RSVP_FIXTURE_API_ORIGIN,
  RSVP_FIXTURE_SHARE_TOKEN,
  RSVP_FIXTURE_TOKENS,
} from "$lib/server/rsvpWireFixture";
import { actions, config, load } from "./+page.server";

const env = vi.hoisted(() => ({
  static: {
    APP_DEPLOYMENT_ENV: "dev",
    CI: "",
    VERCEL: "",
    SHARED_ISR_BYPASS_TOKEN: "b7c1d4e9f2a8b3c6d0e5f1a7b2c8d4e9",
  },
  private: { APP_DEPLOYMENT_ENV: "dev" },
}));

vi.mock("$env/static/private", () => env.static);

vi.mock("$env/dynamic/private", () => ({ env: env.private }));

const SHARE_ORIGIN = "https://dev.shared-internal.corp.reintersect.com";

const DASHBOARD_ORIGIN = "https://dev.dashboard-internal.corp.reintersect.com";

type LoadEvent = Parameters<typeof load>[0];

type ActionEvent = Parameters<typeof actions.record>[0];

const loadInvite = (token: string) => load({ params: { token } } as unknown as LoadEvent);

const answer = (token: string, response: string) => {
  const body = new FormData();

  body.set("response", response);

  return actions.record({
    params: { token },
    request: new Request(`${SHARE_ORIGIN}/rsvp/${token}?/record`, { method: "POST", body }),
  } as unknown as ActionEvent);
};

const recordedPayloads = async () =>
  Promise.all(
    vi
      .mocked(fetch)
      .mock.calls.map(([input, init]) => new Request(input, init))
      .filter(({ method }) => method === "POST")
      .map((request) => request.json()),
  );

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(fakeRsvpBackendFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RSVP page ISR config", () => {
  it("caches the invite like the recap, revalidated on demand when anything changes", () => {
    expect(config).toEqual({
      isr: { expiration: 7200, bypassToken: env.static.SHARED_ISR_BYPASS_TOKEN, allowQuery: [] },
    });
  });
});

describe("RSVP page load", () => {
  it("reads the invite and builds the join link on the dashboard's guest route", async () => {
    const data = await loadInvite(RSVP_FIXTURE_TOKENS.open);

    expect(data.invite).toMatchObject({
      title: "Importer launch plan",
      workspaceName: "Acme",
      logo: { src: null, initial: "A" },
      inviter: { id: "member-ada", name: "Ada Lovelace", initials: "AL", src: null },
      answer: null,
      closed: null,
    });
    expect(data.joinUrl).toBe(
      `${DASHBOARD_ORIGIN}/call/${RSVP_FIXTURE_SHARE_TOKEN}?invite=${RSVP_FIXTURE_TOKENS.open}`,
    );
    expect(vi.mocked(fetch).mock.calls.map(([input]) => String(input))).toEqual([
      `${RSVP_FIXTURE_API_ORIGIN}/call-rsvp/${RSVP_FIXTURE_TOKENS.open}`,
    ]);
  });

  it("offers the invite to calendars through the share app and Google Calendar", async () => {
    const { calendar } = await loadInvite(RSVP_FIXTURE_TOKENS.open);
    const pageUrl = `${SHARE_ORIGIN}/rsvp/${RSVP_FIXTURE_TOKENS.open}`;
    const google = new URL(calendar?.google ?? "");

    expect(calendar?.ics).toBe(`${pageUrl}/invite.ics`);
    expect(Object.fromEntries(google.searchParams)).toEqual({
      action: "TEMPLATE",
      text: "Importer launch plan",
      dates: "20260930T150000Z/20260930T154500Z",
      details: `Change your answer or join the meeting here: ${pageUrl}`,
    });
  });

  it("shows the current answer and why a closed invite can't change", async () => {
    await expect(loadInvite(RSVP_FIXTURE_TOKENS.answered)).resolves.toMatchObject({
      invite: { answer: "maybe", closed: null },
    });
    await expect(loadInvite(RSVP_FIXTURE_TOKENS.live)).resolves.toMatchObject({
      invite: { answer: "going", closed: "live" },
    });
    await expect(loadInvite(RSVP_FIXTURE_TOKENS.cancelled)).resolves.toMatchObject({
      invite: { closed: "cancelled" },
    });
  });

  it("describes the invite for link previews without letting it be indexed", async () => {
    const { meta } = await loadInvite(RSVP_FIXTURE_TOKENS.open);
    const pageUrl = `${SHARE_ORIGIN}/rsvp/${RSVP_FIXTURE_TOKENS.open}`;

    expect(meta).toMatchObject({
      title: "Importer launch plan | Reintersect",
      description: "Ada Lovelace invited you to a meeting on Wed, Sep 30, 3:00 PM UTC.",
      canonical: pageUrl,
      robots: "noindex, nofollow, noarchive",
      openGraph: {
        url: pageUrl,
        title: "Importer launch plan",
        images: [expect.objectContaining({ url: `${pageUrl}/og.png`, width: 1200, height: 630 })],
      },
      twitter: { cardType: "summary_large_image", image: `${pageUrl}/og.png` },
    });
  });

  it("sends an unknown invite to the missing page and a failing backend to the retry page", async () => {
    await expect(loadInvite(RSVP_FIXTURE_TOKENS.unknown)).rejects.toMatchObject({
      status: 404,
      body: { kind: "missing" },
    });
    await expect(loadInvite(RSVP_FIXTURE_TOKENS.down)).rejects.toMatchObject({
      status: 503,
      body: { kind: "failed" },
    });
  });
});

describe("RSVP record action", () => {
  it("records the answer server-side and returns it", async () => {
    await expect(answer(RSVP_FIXTURE_TOKENS.open, "going")).resolves.toEqual({
      answer: "going",
      closed: null,
      failed: false,
    });
    await expect(recordedPayloads()).resolves.toEqual([
      { inviteToken: RSVP_FIXTURE_TOKENS.open, response: "going" },
    ]);
  });

  it("shows why a closed invite can't take an answer", async () => {
    await expect(answer(RSVP_FIXTURE_TOKENS.live, "maybe")).resolves.toMatchObject({
      status: 409,
      data: { answer: null, closed: "live", failed: false },
    });
  });

  it("asks to try again when the backend rate limits or can't be reached", async () => {
    await expect(answer(RSVP_FIXTURE_TOKENS.limited, "going")).resolves.toMatchObject({
      status: 503,
      data: { answer: null, closed: null, failed: true },
    });
  });

  it("sends an unknown invite to the missing page", async () => {
    await expect(answer(RSVP_FIXTURE_TOKENS.unknown, "declined")).rejects.toMatchObject({
      status: 404,
      body: { kind: "missing" },
    });
  });

  it("refuses anything but the three answers without calling the backend", async () => {
    await expect(answer(RSVP_FIXTURE_TOKENS.open, "yes")).resolves.toMatchObject({
      status: 400,
      data: { failed: true },
    });
    await expect(recordedPayloads()).resolves.toEqual([]);
  });
});
