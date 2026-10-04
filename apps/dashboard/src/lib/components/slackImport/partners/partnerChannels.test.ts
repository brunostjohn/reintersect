import { describe, expect, it } from "vitest";
import {
  storyChannel,
  storyGroup,
  storyImportRow,
} from "$lib/components/slackImport/story/slackStoryFixtures";
import {
  circlesReady,
  connectChannelIds,
  offersPartners,
  partnerChannels,
} from "./partnerChannels";
import { partnersRow } from "./partnersStoryFixtures";

const summary = (row = partnersRow()) =>
  partnerChannels(row).map(({ id, availability }) => [id, availability]);

describe("partnerChannels", () => {
  it("lists every shared channel, offered ones first", () => {
    expect(summary()).toEqual([
      ["ext-globex-launch", "offered"],
      ["ext-hooli-billing", "offered"],
      ["ext-initech-pilot", "offered"],
      ["ext-soylent-escalations", "shares"],
      ["ext-vandelay-rfp", "folded"],
      ["ext-wonka-archive", "left"],
    ]);
  });

  it("names the partner from the snapshot and counts the other teams", () => {
    const byId = new Map(partnerChannels(partnersRow()).map((entry) => [entry.id, entry]));

    expect(byId.get("ext-globex-launch")?.partner).toMatchObject({
      teamId: "TGLOBEX",
      name: "Globex",
      others: 0,
    });
    expect(byId.get("ext-initech-pilot")?.partner).toEqual({
      teamId: "TINITECH",
      name: "Initech",
      iconUrl: null,
      others: 1,
    });
    expect(byId.get("ext-hooli-billing")?.partner).toEqual({
      teamId: "THOOLI",
      name: null,
      iconUrl: null,
      others: 0,
    });
  });

  it("shows the circle a channel lands in, and none when it stays in Slack", () => {
    const byId = new Map(partnerChannels(partnersRow()).map((entry) => [entry.id, entry]));

    expect(byId.get("ext-globex-launch")?.circle).toEqual({
      name: "Globex launch",
      emoji: "🚀",
      teamId: "team-group-globex",
    });
    expect(byId.get("ext-vandelay-rfp")?.circle?.name).toBe("Engineering");
    expect(byId.get("ext-wonka-archive")?.circle).toBeNull();
  });

  it("never offers a shared channel inside an existing circle", () => {
    const channels = [
      storyChannel({
        id: "ext-general",
        name: "ext-general",
        groupId: "group-general",
        sharedWithTeamIds: ["TX"],
      }),
    ];
    const row = storyImportRow({
      channels,
      groups: [storyGroup({ id: "group-general", name: "General", position: 0, channels })],
    });

    expect(summary(row)).toEqual([["ext-general", "shares"]]);
  });

  it("leaves a shared channel out until its circle is confirmed", () => {
    const channels = [
      storyChannel({
        id: "ext-acme",
        name: "ext-acme",
        groupId: "group-acme",
        sharedWithTeamIds: ["TACME"],
      }),
    ];
    const group = storyGroup({ id: "group-acme", name: "Acme", position: 0, channels });
    const row = storyImportRow({ channels, groups: [{ ...group, confirmed: false }] });

    expect(summary(row)).toEqual([["ext-acme", "left"]]);
  });
});

describe("connectChannelIds", () => {
  it("connects every offered channel the admin left switched on", () => {
    const entries = partnerChannels(partnersRow());

    expect(connectChannelIds(entries, new Set())).toEqual([
      "ext-globex-launch",
      "ext-hooli-billing",
      "ext-initech-pilot",
    ]);
    expect(
      connectChannelIds(entries, new Set(["ext-hooli-billing", "ext-soylent-escalations"])),
    ).toEqual(["ext-globex-launch", "ext-initech-pilot"]);
  });
});

describe("circlesReady", () => {
  it("waits only for the circles of the chosen channels", () => {
    const creating = partnerChannels(partnersRow({ creating: true }));

    expect(circlesReady(creating, ["ext-globex-launch"])).toBe(false);
    expect(circlesReady(creating, [])).toBe(true);
    expect(circlesReady(partnerChannels(partnersRow()), ["ext-globex-launch"])).toBe(true);
  });
});

describe("offersPartners", () => {
  it("offers the step while any shared channel kept a circle of its own", () => {
    expect(offersPartners(partnersRow({ wizardStep: "people" }))).toBe(true);
    expect(offersPartners(partnersRow({ wizardStep: "people", offered: 0 }))).toBe(false);
    expect(offersPartners(partnersRow({ offered: 0 }))).toBe(true);
    expect(offersPartners(null)).toBe(false);
  });
});
