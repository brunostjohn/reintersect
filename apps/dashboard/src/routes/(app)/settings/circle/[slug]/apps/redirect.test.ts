import { describe, expect, it } from "vitest";
import { load } from "./+page";

const captureRedirect = (url: URL) => {
  try {
    load({ params: { slug: "product" }, url } as Parameters<typeof load>[0]);
  } catch (error) {
    return error;
  }
};

describe("old circle apps settings route", () => {
  it("opens the circle's Webhooks settings", () => {
    const url = new URL("https://app.test/settings/circle/product/apps");

    expect(captureRedirect(url)).toMatchObject({
      status: 302,
      location: "/settings/circle/product/webhooks",
    });
  });

  it("keeps the create dialog param", () => {
    const url = new URL("https://app.test/settings/circle/product/apps?new=1");

    expect(captureRedirect(url)).toMatchObject({
      status: 302,
      location: "/settings/circle/product/webhooks?new=1",
    });
  });
});
