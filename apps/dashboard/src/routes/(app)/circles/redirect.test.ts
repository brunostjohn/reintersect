import { describe, expect, it } from "vitest";
import { load } from "./+page";

const captureRedirect = (url: URL) => {
  try {
    load({ url } as Parameters<typeof load>[0]);
  } catch (error) {
    return error;
  }
};

describe("circles index route", () => {
  it("redirects to every circle", () => {
    expect(captureRedirect(new URL("https://app.test/circles"))).toMatchObject({
      status: 307,
      location: "/circles/all",
    });
  });

  it("keeps the external filter", () => {
    expect(captureRedirect(new URL("https://app.test/circles?external=true"))).toMatchObject({
      status: 307,
      location: "/circles/all?external=true",
    });
  });
});
