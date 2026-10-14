import { describe, expect, it } from "vitest";
import { load } from "./+page";

const captureRedirect = () => {
  try {
    load({ url: new URL("https://app.test/settings/workspace/profile") } as Parameters<
      typeof load
    >[0]);
  } catch (error) {
    return error;
  }
};

describe("old workspace profile route", () => {
  it("lands on the merged Profile page", () => {
    expect(captureRedirect()).toMatchObject({ status: 302, location: "/settings/profile" });
  });
});
