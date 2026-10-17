import { describe, expect, it } from "vitest";
import { appReconsentHref, directInstallSearchOf, reconsentSearchOf } from "./reconsentLink";

describe("reconsent links", () => {
  it("points the install page at the install to review", () => {
    expect(reconsentSearchOf("install-1")).toBe("reconsent=install-1");
    expect(appReconsentHref("install-1")).toBe("/apps/install?reconsent=install-1");
  });

  it("points the install page at an app to install directly", () => {
    expect(directInstallSearchOf("app-1")).toBe("app=app-1");
  });
});
