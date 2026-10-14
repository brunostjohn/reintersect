import { describe, expect, it } from "vitest";
import { load } from "./+page";

const captureRedirect = (url: URL) => {
  try {
    load({ url } as Parameters<typeof load>[0]);
  } catch (error) {
    return error;
  }
};

describe("people index route", () => {
  it("redirects to every person", () => {
    expect(captureRedirect(new URL("https://app.test/people"))).toMatchObject({
      status: 307,
      location: "/people/all",
    });
  });

  it("keeps the search", () => {
    expect(captureRedirect(new URL("https://app.test/people?q=fabia"))).toMatchObject({
      status: 307,
      location: "/people/all?q=fabia",
    });
  });
});
