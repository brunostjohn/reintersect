import { Cookies, Headers } from "@effect/platform";
import { expect, it } from "vitest";
import { applicationCookieHeader, applicationSetCookies, sessionCookieHeader } from "#cookies";
import { PUBLIC_URL } from "#fixtures";

it("selects only the configured session cookie and preserves application cookies", () => {
  const headers = Headers.fromInput({
    cookie:
      "__Secure-reintersect.session_token=production; reintersect-staging.session_token=staging; reintersect-localdev.session_token=local; customer.session_token=customer; better-auth.session_token=legacy; app=one; reintersect.; reintersect.session_token",
  });

  expect(sessionCookieHeader(headers, "reintersect")).toBe(
    "__Secure-reintersect.session_token=production",
  );
  expect(sessionCookieHeader(headers, "reintersect-staging")).toBe(
    "reintersect-staging.session_token=staging",
  );
  expect(sessionCookieHeader(headers, "reintersect-localdev")).toBe(
    "reintersect-localdev.session_token=local",
  );
  expect(applicationCookieHeader(headers)).toBe(
    "reintersect-localdev.session_token=local; customer.session_token=customer; better-auth.session_token=legacy; app=one",
  );
});

it("blocks platform and parent-domain response cookies without merging app cookies", () => {
  const cookies = applicationSetCookies({
    setCookie: [
      "app=one; Path=/",
      "second=two; HttpOnly",
      "reintersect.session_token=bad",
      "reintersect.session_token =bad",
      "__Secure-reintersect-staging.session_data=bad",
      "reintersect-localdev.session_token=local; HttpOnly",
      "customer.session_token=customer; SameSite=Lax",
      "better-auth.session_token=legacy; HttpOnly",
      "parent=bad; Domain=.reintersect.com",
    ],
    hostname: new URL(PUBLIC_URL).hostname,
  });

  expect(Cookies.toSetCookieHeaders(cookies)).toEqual([
    "app=one; Path=/",
    "second=two; HttpOnly",
    "reintersect-localdev.session_token=local; HttpOnly",
    "customer.session_token=customer; SameSite=Lax",
    "better-auth.session_token=legacy; HttpOnly",
  ]);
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
