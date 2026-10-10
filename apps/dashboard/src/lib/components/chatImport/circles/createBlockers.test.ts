import { CHAT_IMPORT_FOLDS_MAX, CHAT_IMPORT_GROUPS_MAX } from "@reintersect/zero";
import { describe, expect, it } from "vitest";
import { createBlockers } from "./createBlockers";
import { SOURCE_COPY } from "./sourceCopy";

const NO_EXCESS = { circles: 0, folds: 0 };

describe("createBlockers", () => {
  it("says nothing while Create is available", () => {
    expect(createBlockers({ unnamed: 0, excess: NO_EXCESS }, SOURCE_COPY.slack)).toEqual([]);
  });

  it("asks for a name when an included circle has none", () => {
    expect(createBlockers({ unnamed: 2, excess: NO_EXCESS }, SOURCE_COPY.slack)).toEqual([
      "Name every circle to continue.",
    ]);
  });

  it("lists every reason Create is held", () => {
    expect(
      createBlockers({ unnamed: 1, excess: { circles: 7, folds: 1 } }, SOURCE_COPY.slack),
    ).toEqual([
      "Name every circle to continue.",
      `You can create up to ${CHAT_IMPORT_GROUPS_MAX} circles, including General. Merge or leave out 7 circles to continue.`,
      `You can import full history for up to ${CHAT_IMPORT_FOLDS_MAX} channels. Switch this channel to the selected window or leave it in Slack to continue.`,
    ]);
  });

  it("names Discord when too many channels would import full history", () => {
    expect(
      createBlockers({ unnamed: 0, excess: { circles: 0, folds: 2 } }, SOURCE_COPY.discord),
    ).toEqual([
      `You can import full history for up to ${CHAT_IMPORT_FOLDS_MAX} channels. Switch 2 channels to the selected window or leave them in Discord to continue.`,
    ]);
  });
});
