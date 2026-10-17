import { describe, expect, it } from "@effect/vitest";
import { isOwnEntityImageKey, transformDeduplicationId, transformTargetId } from "./types";

const APP = { _tag: "app", id: "app-1" } as const;

describe("app icon transform targets", () => {
  it("identifies an app target by the app id", () => {
    expect(transformTargetId(APP)).toBe("app-1");
    expect(transformDeduplicationId(APP, "appIcons/app-1/a.png")).toMatch(
      /^transform-image:app-1:[0-9a-f]{16}$/u,
    );
  });

  it("owns the app's uploaded icons but never its code icons", () => {
    expect(isOwnEntityImageKey(APP, "appIcons/app-1/settings.png")).toBe(true);
    expect(isOwnEntityImageKey(APP, `appIcons/app-1/code/${"c".repeat(64)}.png`)).toBe(false);
    expect(isOwnEntityImageKey(APP, "appIcons/app-10/settings.png")).toBe(false);
    expect(isOwnEntityImageKey(APP, "appIcons/app-2/settings.png")).toBe(false);
    expect(isOwnEntityImageKey(APP, "orgProfiles/app-1/logo.png")).toBe(false);
  });
});
