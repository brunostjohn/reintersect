import { describe, expect, it } from "vitest";
import { resolveBrowserBackendUrl, resolveShareOrigin } from "./serviceOrigins";

const PORTLESS_SHARED = new URL("https://shared.feature-a1b2c3.reintersect.local:1355/call/rcp4k");

const LOCAL_SHARED = new URL("http://localhost:5178/call/rcp4k");

const PRODUCTION_SHARED = new URL("https://shared.reintersect.com/call/rcp4k");

describe("resolveBrowserBackendUrl", () => {
  it("goes through the same-origin dev proxy on a Portless stack host", () => {
    expect(resolveBrowserBackendUrl({ deploymentEnvironment: "", location: PORTLESS_SHARED })).toBe(
      "https://shared.feature-a1b2c3.reintersect.local:1355/__api",
    );
  });

  it("keeps the proxy on a stack host even when a deployment environment leaks in", () => {
    expect(
      resolveBrowserBackendUrl({ deploymentEnvironment: "dev", location: PORTLESS_SHARED }),
    ).toBe("https://shared.feature-a1b2c3.reintersect.local:1355/__api");
  });

  it("uses the dev proxy for an undeployed build outside the stack", () => {
    expect(resolveBrowserBackendUrl({ deploymentEnvironment: "", location: LOCAL_SHARED })).toBe(
      "http://localhost:5178/__api",
    );
  });

  it.each([
    { deploymentEnvironment: "dev", backendUrl: "https://dev.api-internal.corp.reintersect.com" },
    { deploymentEnvironment: "production", backendUrl: "https://api.reintersect.com" },
  ])(
    "calls the $deploymentEnvironment backend directly once deployed",
    ({ deploymentEnvironment, backendUrl }) => {
      expect(resolveBrowserBackendUrl({ deploymentEnvironment, location: PRODUCTION_SHARED })).toBe(
        backendUrl,
      );
    },
  );

  it("ignores lookalike stack hosts", () => {
    expect(
      resolveBrowserBackendUrl({
        deploymentEnvironment: "production",
        location: new URL("https://shared.feature-a1b2c3.reintersect.local.attacker.example:1355/"),
      }),
    ).toBe("https://api.reintersect.com");
  });
});

describe("resolveShareOrigin", () => {
  it.each([
    { deploymentEnvironment: "dev", origin: "https://dev.shared-internal.corp.reintersect.com" },
    { deploymentEnvironment: "production", origin: "https://shared.reintersect.com" },
  ])(
    "names the $deploymentEnvironment share app whatever host served the request",
    ({ deploymentEnvironment, origin }) => {
      expect(
        resolveShareOrigin({
          deploymentEnvironment,
          location: new URL("https://shared-git-feature-reintersect.vercel.app/call/rcp4k"),
        }),
      ).toBe(origin);
    },
  );

  it("uses the serving origin in development", () => {
    expect(resolveShareOrigin({ deploymentEnvironment: "", location: PORTLESS_SHARED })).toBe(
      "https://shared.feature-a1b2c3.reintersect.local:1355",
    );
  });
});
