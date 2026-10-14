import type { ChatCapablePeer } from "#circleChat/types";
import { Effect, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  connectedChatEnabled,
  connectedChatOrganizationIds,
  connectedChatRule,
  connectionKindLock,
  isChatCapableCircle,
  isStructuringFollower,
} from "#circleChat/connected";

const OWN: ChatCapablePeer = {
  id: "own",
  kind: "reintersect",
  status: "active",
  chatChannelKind: null,
  organizationId: "org-own",
};

const SLACK: ChatCapablePeer = {
  id: "slack",
  kind: "slack",
  status: "active",
  chatChannelKind: "text",
  organizationId: null,
};

const PARTNER: ChatCapablePeer = {
  id: "peer",
  kind: "reintersect",
  status: "active",
  chatChannelKind: null,
  organizationId: "org-partner",
};

const circleWith = (peers: ReadonlyArray<ChatCapablePeer>) => ({
  connectPeer: { id: OWN.id, connection: { peers: [OWN, ...peers] } },
});

const enabledFor = (enabled: ReadonlyArray<string>) => (organizationId: string) =>
  Effect.succeed(enabled.includes(organizationId));

describe("isChatCapableCircle", () => {
  it("accepts a circle without a connection", () => {
    expect(isChatCapableCircle({})).toBe(true);
    expect(isChatCapableCircle({ connectPeer: null })).toBe(true);
  });

  it("accepts a circle connected only to a Slack or Discord text channel", () => {
    expect(isChatCapableCircle(circleWith([SLACK]))).toBe(true);
    expect(isChatCapableCircle(circleWith([{ ...SLACK, chatChannelKind: null }]))).toBe(true);
    expect(
      isChatCapableCircle(
        circleWith([
          { id: "discord", kind: "discord", status: "paused", chatChannelKind: "announcement" },
        ]),
      ),
    ).toBe(true);
  });

  it("accepts a circle shared with another Reintersect workspace", () => {
    expect(isChatCapableCircle(circleWith([PARTNER]))).toBe(true);
    expect(isChatCapableCircle(circleWith([SLACK, PARTNER]))).toBe(true);
    expect(isChatCapableCircle(circleWith([{ ...PARTNER, status: "invited" }]))).toBe(true);
  });

  it("refuses a circle connected to a Discord forum or media channel", () => {
    expect(
      isChatCapableCircle(
        circleWith([{ id: "forum", kind: "discord", status: "active", chatChannelKind: "forum" }]),
      ),
    ).toBe(false);
    expect(
      isChatCapableCircle(
        circleWith([
          PARTNER,
          { id: "media", kind: "discord", status: "invited", chatChannelKind: "media" },
        ]),
      ),
    ).toBe(false);
  });

  it("ignores peers that have left the connection", () => {
    expect(
      isChatCapableCircle(
        circleWith([
          SLACK,
          { id: "gone", kind: "reintersect", status: "disconnected", chatChannelKind: null },
          { id: "old", kind: "discord", status: "revoked", chatChannelKind: "forum" },
        ]),
      ),
    ).toBe(true);
  });
});

describe("connectionKindLock", () => {
  const FORUM: ChatCapablePeer = {
    id: "forum",
    kind: "discord",
    status: "active",
    chatChannelKind: "forum",
  };

  it("locks nothing for a circle without a connection", () => {
    expect(connectionKindLock({})).toEqual(Option.none());
    expect(connectionKindLock({ connectPeer: null })).toEqual(Option.none());
  });

  it("locks a circle with a live text channel or workspace partner to chat", () => {
    expect(connectionKindLock(circleWith([SLACK]))).toEqual(Option.some("chat"));
    expect(connectionKindLock(circleWith([{ ...SLACK, status: "paused" }]))).toEqual(
      Option.some("chat"),
    );
    expect(connectionKindLock(circleWith([PARTNER]))).toEqual(Option.some("chat"));
  });

  it("locks a circle with a live forum or media channel to posts", () => {
    expect(connectionKindLock(circleWith([FORUM]))).toEqual(Option.some("posts"));
    expect(
      connectionKindLock(circleWith([PARTNER, { ...FORUM, chatChannelKind: "media" }])),
    ).toEqual(Option.some("posts"));
  });

  it("lifts the lock once no partner is live or the circle's own peer has ended", () => {
    expect(connectionKindLock(circleWith([]))).toEqual(Option.none());
    expect(connectionKindLock(circleWith([{ ...SLACK, status: "revoked" }]))).toEqual(
      Option.none(),
    );
    expect(
      connectionKindLock({
        connectPeer: {
          id: OWN.id,
          connection: { peers: [{ ...OWN, status: "disconnected" }, SLACK] },
        },
      }),
    ).toEqual(Option.none());
  });
});

describe("connectedChatOrganizationIds", () => {
  it("lists the live partner workspaces only, never the circle's own or a chat peer", () => {
    expect(
      connectedChatOrganizationIds(
        circleWith([
          SLACK,
          PARTNER,
          { ...PARTNER, id: "again" },
          { ...PARTNER, id: "third", organizationId: "org-third", status: "paused" },
          { ...PARTNER, id: "left", organizationId: "org-left", status: "disconnected" },
        ]),
      ),
    ).toEqual(["org-partner", "org-third"]);
    expect(connectedChatOrganizationIds({})).toEqual([]);
  });
});

describe("connectedChatRule", () => {
  it("allows chat only while every partner workspace has it on", () => {
    expect(connectedChatRule([])).toBe(true);
    expect(connectedChatRule([true, true])).toBe(true);
    expect(connectedChatRule([true, false])).toBe(false);
  });
});

describe("connectedChatEnabled", () => {
  it("is on for a circle with no partner workspace whatever the lookup says", () => {
    expect(
      Effect.runSync(
        connectedChatEnabled({ circle: circleWith([SLACK]), isEnabled: enabledFor([]) }),
      ),
    ).toBe(true);
  });

  it("is on when the partner workspace has chat on", () => {
    expect(
      Effect.runSync(
        connectedChatEnabled({
          circle: circleWith([PARTNER]),
          isEnabled: enabledFor(["org-partner"]),
        }),
      ),
    ).toBe(true);
  });

  it("falls back for both when a partner workspace has chat off", () => {
    expect(
      Effect.runSync(
        connectedChatEnabled({
          circle: circleWith([PARTNER, { ...PARTNER, id: "third", organizationId: "org-third" }]),
          isEnabled: enabledFor(["org-partner"]),
        }),
      ),
    ).toBe(false);
  });
});

describe("isStructuringFollower", () => {
  const host: ChatCapablePeer = { ...PARTNER, id: "host", role: "host" };
  const guestOwn: ChatCapablePeer = { ...OWN, role: "peer" };
  const guestCircle = (peers: ReadonlyArray<ChatCapablePeer>) => ({
    connectPeer: { id: guestOwn.id, connection: { peers: [guestOwn, ...peers] } },
  });

  it("follows the host while both are live", () => {
    expect(isStructuringFollower(guestCircle([host]))).toBe(true);
    expect(isStructuringFollower(guestCircle([{ ...host, status: "paused" }]))).toBe(true);
  });

  it("leads as the host, unconnected or connected only to a chat channel", () => {
    expect(
      isStructuringFollower({
        connectPeer: {
          id: OWN.id,
          connection: {
            peers: [
              { ...OWN, role: "host" },
              { ...PARTNER, role: "peer" },
            ],
          },
        },
      }),
    ).toBe(false);
    expect(isStructuringFollower({})).toBe(false);
    expect(isStructuringFollower(circleWith([{ ...SLACK, role: "peer" }]))).toBe(false);
  });

  it("leads again once the host or its own peer row has left", () => {
    expect(isStructuringFollower(guestCircle([{ ...host, status: "disconnected" }]))).toBe(false);
    expect(
      isStructuringFollower({
        connectPeer: {
          id: guestOwn.id,
          connection: { peers: [{ ...guestOwn, status: "disconnected" }, host] },
        },
      }),
    ).toBe(false);
  });
});
