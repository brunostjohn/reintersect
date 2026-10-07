import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { chatChannelLabel, peerChannelLabel } from "./peerLabels";

describe("chatChannelLabel", () => {
  it.each([
    ["text", m.connect_settings_channel_text({ name: "general" })],
    ["announcement", m.connect_settings_channel_text({ name: "general" })],
    ["forum", m.connect_settings_channel_forum({ name: "general" })],
    ["media", m.connect_settings_channel_media({ name: "general" })],
    [null, m.connect_settings_channel_text({ name: "general" })],
  ] as const)("labels a %s channel", (kind, label) => {
    expect(chatChannelLabel({ name: "general", kind })).toBe(label);
  });

  it("hashes text channels and names forums by their kind", () => {
    expect(chatChannelLabel({ name: "general", kind: "text" })).toBe("#general");
    expect(chatChannelLabel({ name: "partner-requests", kind: "forum" })).toBe(
      "partner-requests forum",
    );
  });
});

describe("peerChannelLabel", () => {
  it("labels the connected channel of a chat peer", () => {
    expect(
      peerChannelLabel({ kind: "discord", chatChannelName: "requests", chatChannelKind: "forum" }),
    ).toBe(m.connect_settings_channel_forum({ name: "requests" }));
    expect(
      peerChannelLabel({ kind: "slack", chatChannelName: "vendor-ops", chatChannelKind: "text" }),
    ).toBe(m.connect_settings_channel_text({ name: "vendor-ops" }));
  });

  it("labels nothing without a channel name", () => {
    expect(
      peerChannelLabel({ kind: "discord", chatChannelName: null, chatChannelKind: "text" }),
    ).toBeUndefined();
    expect(
      peerChannelLabel({ kind: "slack", chatChannelName: "", chatChannelKind: "text" }),
    ).toBeUndefined();
  });

  it("labels nothing for a Reintersect peer", () => {
    expect(
      peerChannelLabel({ kind: "reintersect", chatChannelName: "general", chatChannelKind: null }),
    ).toBeUndefined();
  });
});
