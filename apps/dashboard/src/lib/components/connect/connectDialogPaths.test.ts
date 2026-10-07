import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { chatPathsCopy, offeredChatPaths } from "./connectDialogPaths";

const host = { kind: "reintersect", status: "active" } as const;

describe("offeredChatPaths", () => {
  it("offers Slack and Discord on a connection without a chat channel", () => {
    expect(offeredChatPaths({ peers: [host], discordEnabled: true })).toEqual(["slack", "discord"]);
  });

  it("offers only Slack while Discord Connect is off", () => {
    expect(offeredChatPaths({ peers: [], discordEnabled: false })).toEqual(["slack"]);
  });

  it("ignores Reintersect peers", () => {
    const peers = [host, { kind: "reintersect", status: "active" }] as const;

    expect(offeredChatPaths({ peers, discordEnabled: true })).toEqual(["slack", "discord"]);
  });

  it.each(["invited", "active", "paused"] as const)(
    "hides Discord while a Slack channel is %s",
    (status) => {
      const peers = [host, { kind: "slack", status }] as const;

      expect(offeredChatPaths({ peers, discordEnabled: true })).toEqual(["slack"]);
    },
  );

  it.each(["invited", "active", "paused"] as const)(
    "hides Slack while a Discord channel is %s",
    (status) => {
      const peers = [host, { kind: "discord", status }] as const;

      expect(offeredChatPaths({ peers, discordEnabled: true })).toEqual(["discord"]);
    },
  );

  it.each(["disconnected", "revoked", "gone"] as const)(
    "offers both again once the Discord channel is %s",
    (status) => {
      const peers = [host, { kind: "discord", status }] as const;

      expect(offeredChatPaths({ peers, discordEnabled: true })).toEqual(["slack", "discord"]);
    },
  );

  it("offers no chat path for a live Discord channel once Discord Connect is off", () => {
    const peers = [host, { kind: "discord", status: "active" }] as const;

    expect(offeredChatPaths({ peers, discordEnabled: false })).toEqual([]);
  });
});

describe("chatPathsCopy", () => {
  it("names Slack and Discord only while both are offered", () => {
    const copy = chatPathsCopy(["slack", "discord"]);

    expect(copy.description()).toBe(m.connect_settings_description_chat());
    expect(copy.connectAction()).toBe(m.connect_settings_connect_action_chat());
  });

  it("names Discord alone once a Discord channel holds the circle", () => {
    const copy = chatPathsCopy(["discord"]);

    expect(copy.description()).toBe(m.connect_settings_description_discord());
    expect(copy.emptyBody()).toBe(m.connect_settings_empty_body_discord());
    expect(copy.connectAction()).toBe(m.connect_settings_connect_action_discord());
    expect(copy.historyHint()).toBe(m.connect_settings_history_hint_discord());
  });

  it("names Slack alone while Discord Connect is off", () => {
    expect(chatPathsCopy(["slack"]).description()).toBe(m.connect_settings_description());
  });

  it("names only workspaces when no chat path is offered", () => {
    const copy = chatPathsCopy([]);

    expect(copy.description()).toBe(m.connect_settings_description_reintersect());
    expect(copy.connectAction()).toBe(m.connect_settings_connect_action_reintersect());
  });
});
