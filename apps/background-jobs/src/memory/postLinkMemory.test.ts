import { describe, expect, it } from "@effect/vitest";
import { preferredSpellings } from "#memory/postLinkMemory";

const spelling = (normalizedName: string, name: string) => ({ name, normalizedName });

describe("preferredSpellings", () => {
  it("picks the spelling the workspace uses most for each entity", () => {
    expect(
      preferredSpellings([
        spelling("github", "github"),
        spelling("github", "GitHub"),
        spelling("github", "GitHub"),
        spelling("austin powers", "Austin Powers"),
        spelling("austin powers", "austin powers"),
        spelling("austin powers", "Austin Powers"),
      ]),
    ).toStrictEqual({ github: "GitHub", "austin powers": "Austin Powers" });
  });

  it("breaks a tie towards the capitalised spelling", () => {
    expect(
      preferredSpellings([spelling("linear", "linear"), spelling("linear", "Linear")]),
    ).toStrictEqual({ linear: "Linear" });
  });
});
