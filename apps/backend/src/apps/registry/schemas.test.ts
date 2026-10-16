import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { AppNameSchema } from "./schemas";

describe("AppNameSchema", () => {
  it("refuses reserved names in app payloads", () => {
    const decode = Schema.decodeUnknownOption(AppNameSchema);

    expect(decode("Reintersect Support")).toEqual(Option.none());
    expect(decode("ＲＥＩＮＴＥＲＳＥＣＴ")).toEqual(Option.none());
    expect(decode("  Acme Deploys ")).toEqual(Option.some("Acme Deploys"));
  });
});
