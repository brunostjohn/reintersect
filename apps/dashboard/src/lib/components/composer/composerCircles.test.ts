import type { ChatCapablePeer } from "@reintersect/database/circleChat";
import { describe, expect, it } from "vitest";
import { composerCircleChoices, composerCircleId, conversationsCircleId } from "./composerCircles";

const PRODUCT = { team: { id: "product", kind: "posts" } } as const;
const GENERAL = { team: { id: "general", kind: "chat" } } as const;
const LAUNCH = { team: { id: "launch", kind: "posts" } } as const;
const FORUM = { team: { id: "forum", kind: "chat" } } as const;
const SLACK = { team: { id: "slack", kind: "chat" } } as const;

const OWN_PEER = {
  id: "own",
  kind: "reintersect",
  status: "active",
  chatChannelKind: null,
} as const;

const connectedTo = (id: string, partner: ChatCapablePeer) => ({
  id,
  connectPeer: { id: OWN_PEER.id, connection: { peers: [OWN_PEER, partner] } },
});

const DISCORD_FORUM = connectedTo("forum", {
  id: "discord",
  kind: "discord",
  status: "active",
  chatChannelKind: "forum",
});
const SLACK_CHANNEL = connectedTo("slack", {
  id: "slack-peer",
  kind: "slack",
  status: "active",
  chatChannelKind: "text",
});

const CIRCLES = [GENERAL, PRODUCT, FORUM, SLACK, LAUNCH];
const CONNECTED = [DISCORD_FORUM, SLACK_CHANNEL];

describe("composerCircleChoices", () => {
  it.each([
    ["off", false],
    ["still loading", undefined],
  ] as const)("offers every circle while circle chat is %s", (_label, chatFlag) => {
    expect(composerCircleChoices({ circles: CIRCLES, connected: CONNECTED, chatFlag })).toEqual({
      circles: CIRCLES,
      chatCircleIds: [],
    });
  });

  it("offers only conversations-only circles once circle chat is on", () => {
    expect(
      composerCircleChoices({ circles: CIRCLES, connected: CONNECTED, chatFlag: true }),
    ).toEqual({
      circles: [PRODUCT, FORUM, LAUNCH],
      chatCircleIds: ["general", "slack"],
    });
  });

  it("keeps a chat circle whose connection cannot carry chat, as the circle itself does", () => {
    const { circles } = composerCircleChoices({
      circles: [FORUM],
      connected: CONNECTED,
      chatFlag: true,
    });

    expect(circles).toEqual([FORUM]);
  });

  it("leaves a connected chat circle out until its connection says otherwise", () => {
    const { circles, chatCircleIds } = composerCircleChoices({
      circles: [FORUM, PRODUCT],
      connected: [],
      chatFlag: true,
    });

    expect(circles).toEqual([PRODUCT]);
    expect(chatCircleIds).toEqual(["forum"]);
  });

  it("leaves out connected chat circles whose Slack channel is live, paused or gone", () => {
    const live = { team: { id: "live", kind: "chat" } } as const;
    const paused = { team: { id: "paused", kind: "chat" } } as const;
    const gone = { team: { id: "gone", kind: "chat" } } as const;
    const slackPeer = (status: string) => ({
      id: "slack-peer",
      kind: "slack",
      status,
      chatChannelKind: "text",
    });

    expect(
      composerCircleChoices({
        circles: [live, paused, gone, PRODUCT],
        connected: [
          connectedTo("live", slackPeer("active")),
          connectedTo("paused", slackPeer("paused")),
          connectedTo("gone", slackPeer("revoked")),
        ],
        chatFlag: true,
      }),
    ).toEqual({ circles: [PRODUCT], chatCircleIds: ["live", "paused", "gone"] });
  });

  it("offers a connected circle switched to conversations only", () => {
    const switched = { team: { id: "slack", kind: "posts" } } as const;

    expect(
      composerCircleChoices({ circles: [switched], connected: CONNECTED, chatFlag: true }),
    ).toEqual({ circles: [switched], chatCircleIds: [] });
  });

  it("offers nothing when every circle is a chat circle", () => {
    expect(
      composerCircleChoices({ circles: [GENERAL, SLACK], connected: CONNECTED, chatFlag: true }),
    ).toEqual({ circles: [], chatCircleIds: ["general", "slack"] });
  });

  it("passes memberships without a circle through untouched", () => {
    const orphan = { team: null };

    expect(
      composerCircleChoices({ circles: [orphan, GENERAL], connected: [], chatFlag: true }).circles,
    ).toEqual([orphan]);
  });
});

describe("composerCircleId", () => {
  const options = { circles: [PRODUCT, LAUNCH], chatCircleIds: ["general", "slack"] };

  it("keeps a conversations-only circle", () => {
    expect(composerCircleId({ ...options, requestedId: "launch" })).toBe("launch");
  });

  it("moves a chat circle to the first conversations-only circle", () => {
    expect(composerCircleId({ ...options, requestedId: "general" })).toBe("product");
  });

  it("moves a chat circle to no circle when none takes conversations", () => {
    expect(
      composerCircleId({ circles: [], chatCircleIds: ["general"], requestedId: "general" }),
    ).toBeNull();
  });

  it("leaves a circle the person is no longer in for them to replace", () => {
    expect(composerCircleId({ ...options, requestedId: "left-circle" })).toBe("left-circle");
  });

  it("stays empty when nothing was asked for", () => {
    expect(composerCircleId({ ...options, requestedId: null })).toBeNull();
  });
});

describe("conversationsCircleId", () => {
  const inCircle = (circleId: string | null, chatFlag: boolean | undefined) =>
    conversationsCircleId({
      circleId,
      circles: composerCircleChoices({ circles: CIRCLES, connected: CONNECTED, chatFlag }).circles,
      chatFlag,
    });

  it("names a conversations-only circle once circle chat is on", () => {
    expect(inCircle("launch", true)).toBe("launch");
    expect(inCircle("forum", true)).toBe("forum");
  });

  it("ignores a chat circle", () => {
    expect(inCircle("general", true)).toBeNull();
    expect(inCircle("slack", true)).toBeNull();
  });

  it("names every circle while circle chat is off", () => {
    expect(inCircle("general", false)).toBe("general");
    expect(inCircle("launch", false)).toBe("launch");
  });

  it("waits for circle chat to settle", () => {
    expect(inCircle("launch", undefined)).toBeNull();
  });

  it("ignores a circle the person is not in and pages outside a circle", () => {
    expect(inCircle("elsewhere", true)).toBeNull();
    expect(inCircle(null, true)).toBeNull();
    expect(inCircle(null, false)).toBeNull();
  });
});
