import type { Cookies } from "@sveltejs/kit";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { DateTime, Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import {
  clearViewerCookie,
  readViewerCookie,
  readViewerNotMember,
  startViewerSignIn,
  takeViewerReturn,
  takeViewerSignInBinding,
  viewerReturnPath,
  writeViewerCookie,
  writeViewerNotMember,
  writeViewerReturn,
} from "./cookie";

const VIEW = { connectionId: "cmconnect7k2m9x", key: "q3Vb8Zp1-xY_4mT0" };

const HOME = `/connect/${VIEW.connectionId}/${VIEW.key}`;

const fakeCookies = () => {
  const jar = new Map<string, string>();
  const cookies = {
    get: (name: string) => jar.get(name),
    set: vi.fn((name: string, value: string) => {
      jar.set(name, value);
    }),
    delete: vi.fn((name: string) => {
      jar.delete(name);
    }),
  };

  return { jar, cookies, typed: cookies as unknown as Cookies };
};

describe("viewer session cookie", () => {
  it("keeps the session scoped to the connection, http-only and until it expires", () => {
    const { cookies, typed } = fakeCookies();
    const expiresAt = DateTime.unsafeMake("2026-11-03T09:00:00.000Z");

    writeViewerCookie({
      cookies: typed,
      connectionId: VIEW.connectionId,
      session: {
        token: "viewer-token",
        expiresAt,
        displayName: "Aaron Boodman",
        avatarUrl: null,
        provider: "slack",
      },
    });

    expect(cookies.set).toHaveBeenCalledExactlyOnceWith(
      `rc_view_${VIEW.connectionId}`,
      JSON.stringify({ token: "viewer-token", displayName: "Aaron Boodman", provider: "slack" }),
      {
        path: `/connect/${VIEW.connectionId}`,
        httpOnly: true,
        sameSite: "lax",
        expires: new Date("2026-11-03T09:00:00.000Z"),
      },
    );
    expect(readViewerCookie(typed, VIEW.connectionId)).toEqual(
      Option.some({ token: "viewer-token", displayName: "Aaron Boodman", provider: "slack" }),
    );
  });

  it("reads a missing or malformed cookie as signed out", () => {
    const { jar, typed } = fakeCookies();

    expect(readViewerCookie(typed, VIEW.connectionId)).toEqual(Option.none());

    jar.set(`rc_view_${VIEW.connectionId}`, "not json");
    expect(readViewerCookie(typed, VIEW.connectionId)).toEqual(Option.none());
  });

  it("clears the cookie on the path it was set on", () => {
    const { cookies, typed } = fakeCookies();

    clearViewerCookie(typed, VIEW.connectionId);

    expect(cookies.delete).toHaveBeenCalledExactlyOnceWith(`rc_view_${VIEW.connectionId}`, {
      path: `/connect/${VIEW.connectionId}`,
      httpOnly: true,
      sameSite: "lax",
    });
  });
});

describe("viewerReturnPath", () => {
  it.each([
    HOME,
    `${HOME}/c/post_1`,
    `${HOME}/c/post_1?reply=reply_2`,
    `${HOME}/c/post_1/call/call_1`,
    `${HOME}?from=slack_card`,
    `${HOME}/c/post_1?reply=reply_2&from=discord_card`,
    `${HOME}/conversations`,
    `${HOME}?message=message_1`,
    `${HOME}?video=file_1&t=83&message=message_1&from=slack_card`,
  ])("returns a reader to %s after sign-in", (candidate) => {
    expect(viewerReturnPath({ view: VIEW, candidate })).toEqual(Option.some(candidate));
  });

  it.each([
    null,
    "https://evil.example/connect",
    `/connect/${VIEW.connectionId}/otherKey`,
    `${HOME}/auth`,
    `${HOME}/start`,
    `${HOME}//evil.example`,
    `${HOME}/c/post_1#x`,
    `${HOME}/conversations/extra`,
    `${HOME}/conversationsx`,
  ])("never returns a reader to %s", (candidate) => {
    expect(viewerReturnPath({ view: VIEW, candidate })).toEqual(Option.none());
  });

  it("takes the remembered page once", () => {
    const { typed } = fakeCookies();

    writeViewerReturn({ cookies: typed, view: VIEW, path: `${HOME}/c/post_1` });

    expect(takeViewerReturn(typed, VIEW)).toEqual(Option.some(`${HOME}/c/post_1`));
    expect(takeViewerReturn(typed, VIEW)).toEqual(Option.none());
  });
});

describe("viewer sign-in browser nonce", () => {
  it("keeps a random nonce in a short http-only cookie and hands out only its hash", () => {
    const { jar, cookies, typed } = fakeCookies();

    const binding = startViewerSignIn({ cookies: typed, connectionId: VIEW.connectionId });
    const nonce = jar.get(`rc_view_signin_${VIEW.connectionId}`) ?? "";

    expect(nonce).toMatch(/^[\w-]{43}$/u);
    expect(binding).toBe(hashSecret(nonce));
    expect(binding).not.toContain(nonce);
    expect(cookies.set).toHaveBeenCalledExactlyOnceWith(
      `rc_view_signin_${VIEW.connectionId}`,
      nonce,
      {
        path: `/connect/${VIEW.connectionId}`,
        httpOnly: true,
        sameSite: "lax",
        maxAge: 600,
      },
    );
  });

  it("gives each sign-in its own nonce", () => {
    const { typed } = fakeCookies();

    const first = startViewerSignIn({ cookies: typed, connectionId: VIEW.connectionId });
    const second = startViewerSignIn({ cookies: typed, connectionId: VIEW.connectionId });

    expect(first).not.toBe(second);
  });

  it("takes the binding once and clears the cookie", () => {
    const { typed } = fakeCookies();

    const binding = startViewerSignIn({ cookies: typed, connectionId: VIEW.connectionId });

    expect(takeViewerSignInBinding({ cookies: typed, connectionId: VIEW.connectionId })).toEqual(
      Option.some(binding),
    );
    expect(takeViewerSignInBinding({ cookies: typed, connectionId: VIEW.connectionId })).toEqual(
      Option.none(),
    );
  });
});

describe("viewer not-member name", () => {
  it("keeps the name the backend returned for ten minutes on the connection's path", () => {
    const { cookies, typed } = fakeCookies();

    writeViewerNotMember({
      cookies: typed,
      connectionId: VIEW.connectionId,
      displayName: "Omar Haddad",
    });

    expect(cookies.set).toHaveBeenCalledExactlyOnceWith(
      `rc_view_as_${VIEW.connectionId}`,
      "Omar Haddad",
      { path: `/connect/${VIEW.connectionId}`, httpOnly: true, sameSite: "lax", maxAge: 600 },
    );
    expect(readViewerNotMember({ cookies: typed, connectionId: VIEW.connectionId })).toEqual(
      Option.some("Omar Haddad"),
    );
  });
});
