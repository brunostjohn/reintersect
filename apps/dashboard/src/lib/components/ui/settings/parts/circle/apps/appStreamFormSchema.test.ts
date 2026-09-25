import { Either, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { AppStreamFormSchema, createAppStreamFormDefaults } from "./appStreamFormSchema";

const decode = Schema.decodeUnknownEither(AppStreamFormSchema);

describe("AppStreamFormSchema", () => {
  it("trims the name and keeps the defaults", () => {
    const result = decode({ ...createAppStreamFormDefaults(), name: "  GitHub  " });

    expect(result).toStrictEqual(Either.right({ name: "GitHub", delivery: "digest" }));
  });

  it("rejects a blank name", () => {
    expect(Either.isLeft(decode({ ...createAppStreamFormDefaults(), name: "   " }))).toBe(true);
  });

  it("accepts 48 characters and rejects 49", () => {
    const defaults = createAppStreamFormDefaults();

    expect(Either.isRight(decode({ ...defaults, name: "a".repeat(48) }))).toBe(true);
    expect(Either.isLeft(decode({ ...defaults, name: "a".repeat(49) }))).toBe(true);
  });

  it("rejects an unknown delivery", () => {
    const defaults = { ...createAppStreamFormDefaults(), name: "Deploys" };

    expect(Either.isLeft(decode({ ...defaults, delivery: "hourly" }))).toBe(true);
  });

  it("decodes each avatar choice", () => {
    const defaults = { ...createAppStreamFormDefaults(), name: "Deploys" };
    const file = new File(["png"], "avatar.png", { type: "image/png" });

    expect(Either.isRight(decode({ ...defaults, avatar: { _tag: "none" } }))).toBe(true);
    expect(
      Either.isRight(decode({ ...defaults, avatar: { _tag: "toolkit", slug: "github" } })),
    ).toBe(true);
    expect(decode({ ...defaults, avatar: { _tag: "file", file } })).toStrictEqual(
      Either.right({ ...defaults, avatar: { _tag: "file", file } }),
    );
  });

  it("rejects an empty toolkit slug and a file that is not a File", () => {
    const defaults = { ...createAppStreamFormDefaults(), name: "Deploys" };

    expect(Either.isLeft(decode({ ...defaults, avatar: { _tag: "toolkit", slug: "" } }))).toBe(
      true,
    );
    expect(Either.isLeft(decode({ ...defaults, avatar: { _tag: "file", file: "a.png" } }))).toBe(
      true,
    );
  });
});
