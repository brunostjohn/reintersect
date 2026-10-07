import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { isConnectChatProvider, liveChatPeerProvider } from "./connect";

describe("isConnectChatProvider", () => {
  it("accepts the chat providers and rejects the Reintersect peer kind", () => {
    expect(isConnectChatProvider("slack")).toBe(true);
    expect(isConnectChatProvider("discord")).toBe(true);
    expect(isConnectChatProvider("reintersect")).toBe(false);
  });
});

describe("liveChatPeerProvider", () => {
  it("returns the first chat peer that is still live", () => {
    expect(
      liveChatPeerProvider([
        { kind: "reintersect", status: "active" },
        { kind: "slack", status: "revoked" },
        { kind: "discord", status: "paused" },
        { kind: "slack", status: "active" },
      ]),
    ).toStrictEqual(Option.some("discord"));
  });

  it("returns none when every chat peer has ended", () => {
    expect(
      liveChatPeerProvider([
        { kind: "reintersect", status: "active" },
        { kind: "slack", status: "disconnected" },
      ]),
    ).toStrictEqual(Option.none());
  });
});
