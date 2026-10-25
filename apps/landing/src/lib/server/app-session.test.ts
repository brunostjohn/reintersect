import { afterEach, describe, expect, it, vi } from "vitest";
import { isPastOnboarding, readAppSession } from "./app-session";

const READY = {
  _tag: "Full",
  user: { firstName: "Maya", lastName: "Chen" },
  session: { activeOrganizationId: "org" },
  member: { id: "member" },
  domainJoinOffer: null,
  activeSubscription: { id: "subscription" },
};

const SESSION_COOKIE = "__Secure-reintersect.session_token=token";

const API_ORIGIN = "https://api.example.test";

const read = (cookieHeader: string | null) =>
  readAppSession({ cookieHeader, apiOrigin: API_ORIGIN });

const answer = (body: unknown, status = 200) => {
  const fetch = vi.fn(() => Promise.resolve(Response.json(body, { status })));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("isPastOnboarding", () => {
  it("accepts a workspace member with names and a subscription", () => {
    expect(isPastOnboarding(READY)).toBe(true);
  });

  it.each([
    ["a partial session", { ...READY, _tag: "Partial" }],
    ["a missing last name", { ...READY, user: { firstName: "Maya", lastName: "null" } }],
    ["an open domain join offer", { ...READY, domainJoinOffer: { organizationId: "org" } }],
    ["no active workspace", { ...READY, session: { activeOrganizationId: null } }],
    ["no membership", { ...READY, member: {} }],
    ["no subscription", { ...READY, activeSubscription: undefined }],
  ])("rejects %s", (_label, data) => {
    expect(isPastOnboarding(data)).toBe(false);
  });
});

describe("readAppSession", () => {
  it("answers without the backend when there is no session cookie", async () => {
    const fetch = answer(READY);

    await expect(read("ph_session=1; theme=dark")).resolves.toBe(false);
    await expect(read(null)).resolves.toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("forwards only the session cookies to the auth data endpoint", async () => {
    const fetch = answer(READY);

    await expect(
      read(`ph_session=1; ${SESSION_COOKIE}; __Secure-reintersect.session_data=cache; theme=dark`),
    ).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      `${API_ORIGIN}/user/auth-data`,
      expect.objectContaining({
        headers: {
          accept: "application/json",
          cookie: `${SESSION_COOKIE}; __Secure-reintersect.session_data=cache`,
        },
      }),
    );
  });

  it("treats a rejected session as signed out", async () => {
    answer({ _tag: "UnauthorizedError" }, 401);

    await expect(read(SESSION_COOKIE)).resolves.toBe(false);
  });

  it("treats an unreachable backend as signed out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("fetch failed"))),
    );

    await expect(read(SESSION_COOKIE)).resolves.toBe(false);
  });
});
