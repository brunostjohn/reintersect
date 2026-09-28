import { describe, expect, it } from "vitest";
import { granolaLinkSummary } from "./granolaLinkSummary";

const design = { name: "Design" };

const general = { name: "General" };

const circleLink = (externalId: string, teamId: string, team = design) => ({
  externalId,
  teamId,
  team,
});

describe("granolaLinkSummary", () => {
  it("says nothing is linked before any folder has a home", () => {
    expect(granolaLinkSummary({ workspaceLinks: [], circleLinks: [] })).toBe(
      "No folders linked yet",
    );
  });

  it("names the whole workspace when every note is included", () => {
    expect(
      granolaLinkSummary({
        workspaceLinks: [{ externalId: "workspace" }, { externalId: "fol_hiring" }],
        circleLinks: [circleLink("fol_design", "team-design")],
      }),
    ).toBe("Every note goes to the whole workspace");
  });

  it("counts folders shared with the whole workspace", () => {
    expect(
      granolaLinkSummary({ workspaceLinks: [{ externalId: "fol_hiring" }], circleLinks: [] }),
    ).toBe("1 folder goes to the whole workspace");
  });

  it("names the only circle that receives folders", () => {
    expect(
      granolaLinkSummary({
        workspaceLinks: [],
        circleLinks: [
          circleLink("fol_design", "team-design"),
          circleLink("fol_crit", "team-design"),
        ],
      }),
    ).toBe("2 folders go to Design");
  });

  it("counts circles when folders go to several", () => {
    expect(
      granolaLinkSummary({
        workspaceLinks: [],
        circleLinks: [
          circleLink("fol_design", "team-design"),
          circleLink("fol_design", "team-general", general),
        ],
      }),
    ).toBe("1 folder goes to 2 circles");
  });

  it("counts a single circle whose name has not synced yet", () => {
    expect(
      granolaLinkSummary({
        workspaceLinks: [],
        circleLinks: [{ externalId: "fol_design", teamId: "team-design", team: undefined }],
      }),
    ).toBe("1 folder goes to 1 circle");
  });

  it("combines the workspace and circles", () => {
    expect(
      granolaLinkSummary({
        workspaceLinks: [{ externalId: "fol_hiring" }],
        circleLinks: [circleLink("fol_design", "team-design")],
      }),
    ).toBe("2 folders go to the whole workspace and 1 circle");
  });
});
