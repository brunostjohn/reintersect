import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { TimestampSchema } from "./timestamp";

const decode = Schema.decodeUnknownEither(TimestampSchema);

describe("TimestampSchema", () => {
  it("accepts real instants in every supported offset form", () => {
    for (const value of [
      "2026-08-14T18:00:00Z",
      "2026-08-14T18:00:00.123Z",
      "2026-08-14T18:00:00+02:00",
      "2024-02-29T00:00:00Z",
    ]) {
      expect(Either.isRight(decode(value))).toBe(true);
    }
  });

  it("rejects impossible calendar dates the format alone allows", () => {
    for (const value of [
      "2026-99-99T99:99:99Z",
      "2026-13-01T00:00:00Z",
      "2026-02-30T00:00:00Z",
      "2026-02-29T00:00:00Z",
      "2026-04-31T00:00:00Z",
      "2026-08-00T00:00:00Z",
      "2026-08-14T25:00:00Z",
    ]) {
      expect(Either.isLeft(decode(value))).toBe(true);
    }
  });

  it("rejects non-ISO shapes", () => {
    for (const value of ["2026-08-14", "14/08/2026", "2026-08-14T18:00:00"]) {
      expect(Either.isLeft(decode(value))).toBe(true);
    }
  });
});
