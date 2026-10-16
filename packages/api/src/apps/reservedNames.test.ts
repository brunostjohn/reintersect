import { describe, expect, it } from "vitest";
import { isReservedAppName, isReservedAppSlug } from "./reservedNames";

describe("isReservedAppName", () => {
  it.each([
    "Reintersect",
    "Reintersect Support",
    "Re-intersect Security",
    "ＲＥＩＮＴＥＲＳＥＣＴ",
    " ADMIN ",
    "Support",
    "System",
  ])("reserves %s", (name) => {
    expect(isReservedAppName(name)).toBe(true);
  });

  it.each(["My Reintersect App", "Security Scanner", "Acme Deploys", "Launch Tasks"])(
    "allows %s",
    (name) => {
      expect(isReservedAppName(name)).toBe(false);
    },
  );
});

describe("isReservedAppSlug", () => {
  it.each(["login", "support", "www", "dispatch", "reintersect", "reintersect-billing"])(
    "reserves %s",
    (slug) => {
      expect(isReservedAppSlug(slug)).toBe(true);
    },
  );

  it.each(["linear-sync", "login-helper", "my-reintersect-app", "launch-tasks"])(
    "allows %s",
    (slug) => {
      expect(isReservedAppSlug(slug)).toBe(false);
    },
  );
});
