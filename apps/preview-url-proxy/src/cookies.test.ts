import { Cookies, Headers } from "@effect/platform";
import { Option } from "effect";
import { expect, it } from "vitest";
import {
  applicationCookieHeader,
  applicationSetCookies,
  grantCookieName,
  grantCookieValue,
  sessionCookieHeader,
  setGrantCookie,
} from "#cookies";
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
  expect(applicationCookieHeader(headers, "reintersect")).toBe(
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
    authCookiePrefix: "reintersect",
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
    authCookiePrefix: "reintersect",
  });

  expect(Cookies.toSetCookieHeaders(cookies)).toEqual([
    "scoped=value; Path=/app",
    "encoded=YWJj==; HttpOnly",
  ]);
});

it("treats host-prefixed platform cookies as platform cookies", () => {
  const headers = Headers.fromInput({
    cookie:
      "app=one; __Host-reintersect.preview_grant=sealed; __Host-reintersect-staging.preview_grant=staging; __Host-app=two",
  });

  expect(applicationCookieHeader(headers, "reintersect")).toBe("app=one; __Host-app=two");
  expect(
    Cookies.toSetCookieHeaders(
      applicationSetCookies({
        setCookie: [
          "__Host-reintersect.preview_grant=forged; Path=/; Secure; HttpOnly",
          "__Host-reintersect-staging.preview_grant=forged; Path=/; Secure",
          "__Host-app=two; Path=/; Secure",
        ],
        hostname: new URL(PUBLIC_URL).hostname,
        authCookiePrefix: "reintersect",
      }),
    ),
  ).toEqual(["__Host-app=two; Path=/; Secure"]);
});

it("reads only the exact host-prefixed grant cookie", () => {
  expect(grantCookieName("reintersect-staging")).toBe("__Host-reintersect-staging.preview_grant");
  expect(
    grantCookieValue(
      Headers.fromInput({
        cookie:
          "reintersect.preview_grant=plain; __Secure-reintersect.preview_grant=secure; __Host-reintersect-staging.preview_grant=staging; __Host-reintersect.preview_grant=sealed.value",
      }),
      "reintersect",
    ),
  ).toEqual(Option.some("sealed.value"));
  expect(
    grantCookieValue(
      Headers.fromInput({ cookie: "reintersect.preview_grant=plain; app=one" }),
      "reintersect",
    ),
  ).toEqual(Option.none());
  expect(grantCookieValue(Headers.fromInput({}), "reintersect")).toEqual(Option.none());
});

it("serializes the grant as a host-only secure cookie", () => {
  const cookies = setGrantCookie({
    cookies: applicationSetCookies({
      setCookie: ["app=one; Path=/"],
      hostname: new URL(PUBLIC_URL).hostname,
      authCookiePrefix: "reintersect",
    }),
    prefix: "reintersect",
    value: "c2VhbGVk-Z3JhbnQ_",
  });
  const [app, grant] = Cookies.toSetCookieHeaders(cookies);

  expect(app).toBe("app=one; Path=/");
  expect(grant).toBe(
    "__Host-reintersect.preview_grant=c2VhbGVk-Z3JhbnQ_; Max-Age=28800; Path=/; HttpOnly; Secure; SameSite=Lax",
  );
  expect(grant).not.toMatch(/domain=/iu);
});

it("withholds the configured local grant cookie while local session cookies still reach the app", () => {
  const { hostname } = new URL(PUBLIC_URL);
  const headers = Headers.fromInput({
    cookie:
      "app=one; __Host-reintersect-localdev.preview_grant=sealed; reintersect-localdev.session_token=local",
  });

  expect(applicationCookieHeader(headers, "reintersect-localdev")).toBe(
    "app=one; reintersect-localdev.session_token=local",
  );
  expect(
    Cookies.toSetCookieHeaders(
      applicationSetCookies({
        setCookie: [
          "__Host-reintersect-localdev.preview_grant=forged; Path=/; Secure; HttpOnly",
          "reintersect-localdev.preview_grant=forged",
          "reintersect-localdev.session_token=local; HttpOnly",
        ],
        hostname,
        authCookiePrefix: "reintersect-localdev",
      }),
    ),
  ).toEqual(["reintersect-localdev.session_token=local; HttpOnly"]);
});

it("drops a grant whose Set-Cookie would exceed the browser cookie budget", () => {
  const cookies = applicationSetCookies({
    setCookie: ["app=one; Path=/"],
    hostname: new URL(PUBLIC_URL).hostname,
    authCookiePrefix: "reintersect",
  });

  expect(
    Cookies.toSetCookieHeaders(
      setGrantCookie({ cookies, prefix: "reintersect", value: "a".repeat(3700) }),
    ),
  ).toHaveLength(2);
  expect(
    Cookies.toSetCookieHeaders(
      setGrantCookie({ cookies, prefix: "reintersect", value: "a".repeat(3800) }),
    ),
  ).toEqual(["app=one; Path=/"]);
});
