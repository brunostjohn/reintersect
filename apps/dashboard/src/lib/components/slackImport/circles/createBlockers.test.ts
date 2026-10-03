import { SLACK_IMPORT_FOLDS_MAX, SLACK_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { describe, expect, it } from "vitest";
import { createBlockers } from "./createBlockers";

const NO_EXCESS = { circles: 0, folds: 0 };

describe("createBlockers", () => {
  it("says nothing while Create is available", () => {
    expect(createBlockers({ unnamed: 0, excess: NO_EXCESS })).toEqual([]);
  });

  it("asks for a name when an included circle has none", () => {
    expect(createBlockers({ unnamed: 2, excess: NO_EXCESS })).toEqual([
      "Name every circle to continue.",
    ]);
  });

  it("lists every reason Create is held", () => {
    expect(createBlockers({ unnamed: 1, excess: { circles: 7, folds: 1 } })).toEqual([
      "Name every circle to continue.",
      `You can create up to ${SLACK_IMPORT_GROUPS_MAX} circles, including General. Merge or leave out 7 circles to continue.`,
      `Up to ${SLACK_IMPORT_FOLDS_MAX} channels can become conversations. Make 1 of them a channel or leave it in Slack to continue.`,
    ]);
  });
});
