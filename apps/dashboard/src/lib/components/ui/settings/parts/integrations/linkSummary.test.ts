import { GRANOLA_WORKSPACE_FOLDER_ID } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import { describeLinks } from "./linkSummary";

const named = (externalName: string, externalId = "external-1") => ({ externalId, externalName });

const unnamed = (externalId: string) => ({ externalId, externalName: null });

describe("describeLinks", () => {
  it("says nothing is linked when a provider has no links", () => {
    expect(describeLinks("Github", [])).toBe("Nothing linked yet");
    expect(describeLinks("Linear", [])).toBe("Nothing linked yet");
    expect(describeLinks("Granola", [])).toBe("Nothing linked yet");
  });

  it("names the only linked row", () => {
    expect(describeLinks("Github", [named("reintersect/dashboard")])).toBe("reintersect/dashboard");
    expect(describeLinks("Linear", [named("Platform")])).toBe("Platform");
    expect(describeLinks("Granola", [named("Design reviews", "fol_design")])).toBe(
      "Design reviews",
    );
  });

  it("falls back to the provider noun when the only row has no name", () => {
    expect(describeLinks("Github", [unnamed("12345")])).toBe("1 repository");
    expect(describeLinks("Linear", [unnamed("team-core")])).toBe("1 team");
    expect(describeLinks("Granola", [unnamed("fol_design")])).toBe("1 folder");
  });

  it("falls back to the provider noun when the only row carries no external id", () => {
    expect(describeLinks("Linear", [{ externalName: null }])).toBe("1 team");
  });

  it("counts several linked rows", () => {
    expect(describeLinks("Github", [named("a"), named("b"), named("c")])).toBe("3 repositories");
    expect(describeLinks("Linear", [named("a"), named("b")])).toBe("2 teams");
    expect(
      describeLinks("Granola", [
        named("a", "fol_a"),
        named("b", "fol_b"),
        named("c", "fol_c"),
        named("d", "fol_d"),
      ]),
    ).toBe("4 folders");
  });

  it("reads the Granola workspace folder as everything", () => {
    expect(describeLinks("Granola", [unnamed(GRANOLA_WORKSPACE_FOLDER_ID)])).toBe("Everything");
    expect(
      describeLinks("Granola", [named("Design reviews", "fol_design"), unnamed("workspace")]),
    ).toBe("Everything");
  });

  it("keeps counting when another provider uses that external id", () => {
    expect(describeLinks("Github", [unnamed(GRANOLA_WORKSPACE_FOLDER_ID)])).toBe("1 repository");
  });
});
