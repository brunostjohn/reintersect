import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { authCookiePrefixFor, sessionCookieHeader } from "./sessionCookie";

const PRODUCTION_SESSION = "reintersect.session_token";

describe("the Reintersect session cookie", () => {
  it.each([
    ["production", "reintersect"],
    ["dev", "reintersect-staging"],
    ["", "reintersect-localdev"],
  ])("uses the backend's cookie prefix for the %j deployment", (environment, prefix) => {
    expect(authCookiePrefixFor(environment)).toBe(prefix);
  });

  it("keeps only the session token, secure or not, exactly as the browser sent it", () => {
    const cookieHeader = [
      "theme=dark",
      "__Secure-reintersect.session_token=abc.def%2Bghi%3D",
      "__Secure-reintersect.session_data=cached",
      "reintersect.session_token=plain.token",
      "ph_phc_project=%7B%22distinct_id%22%7D",
    ].join("; ");

    expect(sessionCookieHeader({ cookieHeader, name: PRODUCTION_SESSION })).toEqual(
      Option.some(
        "__Secure-reintersect.session_token=abc.def%2Bghi%3D; reintersect.session_token=plain.token",
      ),
    );
  });

  it("ignores another deployment's session, an empty value, and a missing header", () => {
    expect(
      sessionCookieHeader({
        cookieHeader: "__Secure-reintersect-staging.session_token=staging.token",
        name: PRODUCTION_SESSION,
      }),
    ).toEqual(Option.none());
    expect(
      sessionCookieHeader({
        cookieHeader: "__Secure-reintersect.session_token=",
        name: PRODUCTION_SESSION,
      }),
    ).toEqual(Option.none());
    expect(sessionCookieHeader({ cookieHeader: null, name: PRODUCTION_SESSION })).toEqual(
      Option.none(),
    );
  });
});
