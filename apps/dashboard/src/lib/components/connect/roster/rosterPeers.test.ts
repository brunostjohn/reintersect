import type { ChatRosterPeerSource } from "./types.ts";
import { describe, expect, it } from "vitest";
import { chatRosterPeers, liveChatRosterPeer, rosterMentionLabel } from "./rosterPeers.ts";

const SYNCED_AT = Date.UTC(2026, 9, 1, 10);
const FROZEN_AT = Date.UTC(2026, 9, 3, 10);

const peer = (overrides: Partial<ChatRosterPeerSource>): ChatRosterPeerSource => ({
  id: "peer-discord",
  kind: "discord",
  status: "active",
  displayName: "Acme",
  chatChannelName: "general",
  rosterCount: 142,
  rosterSyncedAt: SYNCED_AT,
  rosterFrozenAt: null,
  ...overrides,
});

describe("chatRosterPeers", () => {
  it("keeps live and frozen chat peers and drops workspaces and ended peers without a roster", () => {
    const peers = chatRosterPeers({
      ownStatus: "active",
      peers: [
        peer({ id: "peer-host", kind: "reintersect" }),
        peer({ id: "peer-discord" }),
        peer({
          id: "peer-slack-old",
          kind: "slack",
          status: "disconnected",
          rosterFrozenAt: FROZEN_AT,
        }),
        peer({ id: "peer-slack-never", kind: "slack", status: "revoked" }),
        peer({ id: "peer-paused", kind: "slack", status: "paused", rosterSyncedAt: null }),
      ],
    });

    expect(peers.map(({ id, live, frozenAt }) => ({ id, live, frozenAt }))).toEqual([
      { id: "peer-discord", live: true, frozenAt: null },
      { id: "peer-slack-old", live: false, frozenAt: FROZEN_AT },
      { id: "peer-paused", live: true, frozenAt: null },
    ]);
    expect(peers[0]).toMatchObject({
      provider: "discord",
      channelName: "general",
      rosterCount: 142,
      syncedAt: SYNCED_AT,
    });
    expect(liveChatRosterPeer(peers)?.id).toBe("peer-discord");
  });

  it("shows nothing while the circle's own side is not live", () => {
    expect(chatRosterPeers({ ownStatus: undefined, peers: [peer({})] })).toEqual([]);
    expect(chatRosterPeers({ ownStatus: "invited", peers: [peer({})] })).toEqual([]);
    expect(chatRosterPeers({ ownStatus: "disconnected", peers: [peer({})] })).toEqual([]);
  });

  it("has no live peer when only a frozen roster is left", () => {
    const peers = chatRosterPeers({
      ownStatus: "active",
      peers: [peer({ status: "gone", rosterFrozenAt: FROZEN_AT })],
    });

    expect(peers).toHaveLength(1);
    expect(liveChatRosterPeer(peers)).toBeUndefined();
  });
});

describe("rosterMentionLabel", () => {
  it("names the channel, or the server when the channel name is missing", () => {
    const [discord] = chatRosterPeers({ ownStatus: "active", peers: [peer({})] });
    const [slack] = chatRosterPeers({
      ownStatus: "active",
      peers: [peer({ kind: "slack", displayName: "Rocicorp", chatChannelName: "" })],
    });

    expect(discord && rosterMentionLabel(discord)).toBe("#general on Discord");
    expect(slack && rosterMentionLabel(slack)).toBe("Rocicorp on Slack");
  });
});
