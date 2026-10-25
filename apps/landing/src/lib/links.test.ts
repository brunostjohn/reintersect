import { describe, expect, it } from "vitest";
import { SIGN_IN_HREF, signupHref } from "./links";

describe("signupHref", () => {
  it("links to the auth page when the visit carries nothing to forward", () => {
    expect(signupHref(new URLSearchParams())).toBe("https://app.reintersect.com/auth");
    expect(signupHref(new URLSearchParams())).toBe(SIGN_IN_HREF);
  });

  it("forwards an invite code", () => {
    expect(signupHref(new URLSearchParams("code=FATHOM42"))).toBe(
      "https://app.reintersect.com/auth?code=FATHOM42",
    );
  });

  it("accepts ref as an alias and prefers code when both are present", () => {
    expect(signupHref(new URLSearchParams("ref=FATHOM42"))).toBe(
      "https://app.reintersect.com/auth?code=FATHOM42",
    );
    expect(signupHref(new URLSearchParams("ref=OTHER&code=FATHOM42"))).toBe(
      "https://app.reintersect.com/auth?code=FATHOM42",
    );
  });

  it("ignores blank codes", () => {
    expect(signupHref(new URLSearchParams("code=%20&ref="))).toBe(
      "https://app.reintersect.com/auth",
    );
  });

  it("forwards utm parameters and drops everything else", () => {
    const search = new URLSearchParams(
      "utm_source=linkedin&utm_campaign=launch&utm_medium=&gclid=abc&code=FATHOM42",
    );

    expect(signupHref(search)).toBe(
      "https://app.reintersect.com/auth?code=FATHOM42&utm_source=linkedin&utm_campaign=launch",
    );
  });
});
