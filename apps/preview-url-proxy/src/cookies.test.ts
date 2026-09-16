import { Cookies, Headers } from "@effect/platform";
import { expect, it } from "vitest";
import { applicationCookieHeader, applicationSetCookies, sessionCookieHeader } from "#cookies";
import { PUBLIC_URL } from "#fixtures";

it("drops request cookie entries without a value instead of mangling their names", () => {
  const headers = Headers.fromInput({
    cookie: "better-auth.session_token=secret; app=one; better-auth.; better-auth.session_token",
  });

  expect(sessionCookieHeader(headers)).toBe("better-auth.session_token=secret");
  expect(applicationCookieHeader(headers)).toBe("app=one");
});

it("blocks platform and parent-domain response cookies without merging app cookies", () => {
  const cookies = applicationSetCookies({
    setCookie: [
      "app=one; Path=/",
      "second=two; HttpOnly",
      "better-auth.session_token=bad",
      "better-auth.session_token =bad",
      "__Secure-better-auth.session_token=bad",
      "parent=bad; Domain=.reintersect.com",
    ],
    hostname: new URL(PUBLIC_URL).hostname,
  });

  expect(Cookies.toSetCookieHeaders(cookies)).toEqual(["app=one; Path=/", "second=two; HttpOnly"]);
});

it("keeps a cookie scoped to the preview host and drops its redundant domain", () => {
  const { hostname } = new URL(PUBLIC_URL);
  const cookies = applicationSetCookies({
    setCookie: [`scoped=value; Domain=${hostname}; Path=/app`, "encoded=YWJj==; HttpOnly"],
    hostname,
  });

  expect(Cookies.toSetCookieHeaders(cookies)).toEqual([
    "scoped=value; Path=/app",
    "encoded=YWJj==; HttpOnly",
  ]);
});
