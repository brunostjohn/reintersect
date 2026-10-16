import { describe, expect, it } from "vitest";
import { appReconsentHref, reconsentSearchOf } from "./reconsentLink";

describe("reconsent links", () => {
  it("points the install page at the install to review", () => {
    expect(reconsentSearchOf("install-1")).toBe("reconsent=install-1");
    expect(appReconsentHref("install-1")).toBe("/apps/install?reconsent=install-1");
  });
});
