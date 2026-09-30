import { describe, expect, it } from "vitest";
import { resolveServiceOrigin } from "$lib/serviceOrigins";

const PORTLESS_DASHBOARD = new URL("https://dashboard.feature-a1b2c3.reintersect.local:1355/");

describe("resolveServiceOrigin", () => {
  it("puts the share app next to the Portless dashboard", () => {
    expect(
      resolveServiceOrigin({
        deploymentEnvironment: "undeployed",
        location: PORTLESS_DASHBOARD,
        service: "shared",
      }),
    ).toBe("https://shared.feature-a1b2c3.reintersect.local:1355");
  });

  it.each([
    { deploymentEnvironment: "production", origin: "https://shared.reintersect.com" },
    { deploymentEnvironment: "dev", origin: "https://dev.shared-internal.corp.reintersect.com" },
  ])(
    "maps the share app for the $deploymentEnvironment deployment",
    ({ deploymentEnvironment, origin }) => {
      expect(
        resolveServiceOrigin({
          deploymentEnvironment,
          location: new URL("https://app.reintersect.com/"),
          service: "shared",
        }),
      ).toBe(origin);
    },
  );
});
