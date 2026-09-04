import { describe, expect, it } from "vitest";
import { load } from "./+page";

const captureRedirect = (url: URL) => {
  try {
    load({ url } as Parameters<typeof load>[0]);
  } catch (error) {
    return error;
  }
};

describe("old workspace connector route", () => {
  it("redirects to the nested workspace agent route", () => {
    expect(
      captureRedirect(new URL("https://app.test/settings/workspace/connectors")),
    ).toMatchObject({
      status: 302,
      location: "/settings/workspace/agents/connectors",
    });
  });

  it("preserves the query string", () => {
    expect(
      captureRedirect(new URL("https://app.test/settings/workspace/connectors?connected=github")),
    ).toMatchObject({
      status: 302,
      location: "/settings/workspace/agents/connectors?connected=github",
    });
  });
});
