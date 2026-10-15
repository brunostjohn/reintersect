import { describe, expect, it } from "vitest";
import { CIRCLE_SETTINGS_SECTIONS, circleSettingsSections } from "./circleSettingsSections";

const MEMBER = {
  canManage: false,
  connections: false,
  chat: false,
  memory: false,
  integrations: false,
};

describe("circleSettingsSections", () => {
  it("shows a member the pages every member can open", () => {
    expect(circleSettingsSections(MEMBER)).toEqual(["members", "emoji", "notifications"]);
  });

  it("adds statuses after notifications in a chat circle", () => {
    expect(circleSettingsSections({ ...MEMBER, chat: true })).toEqual([
      "members",
      "emoji",
      "notifications",
      "statuses",
    ]);
  });

  it("keeps connections and integrations behind admin rights", () => {
    expect(
      circleSettingsSections({ ...MEMBER, connections: true, memory: true, integrations: true }),
    ).toEqual(["members", "emoji", "notifications", "memory"]);
  });

  it("shows an admin every page, in order, when every feature is on", () => {
    expect(
      circleSettingsSections({
        canManage: true,
        connections: true,
        chat: true,
        memory: true,
        integrations: true,
      }),
    ).toEqual(CIRCLE_SETTINGS_SECTIONS);
  });
});
