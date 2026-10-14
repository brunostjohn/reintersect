import { describe, expect, it } from "vitest";
import { load } from "./+page";

const captureRedirect = (url: URL) => {
  try {
    load({ url } as Parameters<typeof load>[0]);
  } catch (error) {
    return error;
  }
};

describe("old workspace invites route", () => {
  it("opens the pending invites filter on Members", () => {
    expect(captureRedirect(new URL("https://app.test/settings/workspace/invites"))).toMatchObject({
      status: 302,
      location: "/settings/workspace/members?filter=pending",
    });
  });

  it("keeps the invite dialog, landing and circle deep link params", () => {
    const landing = "/circles/product/conversation/post-1";
    const url = new URL("https://app.test/settings/workspace/invites");

    url.searchParams.set("invite", "true");
    url.searchParams.set("landing", landing);
    url.searchParams.set("circle", "circle-1");
    url.searchParams.set("unrelated", "dropped");

    const location = new URL(
      (captureRedirect(url) as { location: string }).location,
      "https://app.test",
    );

    expect(location.pathname).toBe("/settings/workspace/members");
    expect(Object.fromEntries(location.searchParams)).toEqual({
      filter: "pending",
      invite: "true",
      landing,
      circle: "circle-1",
    });
  });
});
