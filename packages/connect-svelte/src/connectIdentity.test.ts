import type { ConnectPeerState, OwnConnectPeer } from "./connectIdentity";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { chatPeerProvider, connectIdentity, withoutReadOnlyCopies } from "./connectIdentity";

const CREATED_AT = Date.UTC(2026, 8, 1);
const ENDED_AT = Date.UTC(2026, 8, 20);

const peerState = (
  overrides: Pick<ConnectPeerState, "id" | "role"> & Partial<ConnectPeerState>,
): ConnectPeerState => ({
  kind: "reintersect",
  status: "active",
  statusReason: null,
  displayName: overrides.id,
  avatarUrl: null,
  organizationId: null,
  disconnectedAt: null,
  updatedAt: CREATED_AT,
  ...overrides,
});

const ownPeer = (own: ConnectPeerState, siblings: ReadonlyArray<ConnectPeerState>) =>
  ({ ...own, connection: { peers: [own, ...siblings] } }) satisfies OwnConnectPeer;

describe("connectIdentity", () => {
  it("keeps a live peer copy writable with the host as its counterpart", () => {
    const identity = connectIdentity(
      ownPeer(peerState({ id: "copy", role: "peer" }), [peerState({ id: "host", role: "host" })]),
    );

    expect(identity.readOnly).toBe(false);
    expect(identity.live).toBe(true);
    expect(identity.counterpart?.id).toBe("host");
  });

  it.each(["disconnected", "revoked", "gone"])("makes a %s peer copy read-only", (status) => {
    const identity = connectIdentity(
      ownPeer(peerState({ id: "copy", role: "peer", status, disconnectedAt: ENDED_AT }), [
        peerState({ id: "host", role: "host" }),
      ]),
    );

    expect(identity.readOnly).toBe(true);
    expect(identity.live).toBe(false);
    expect(identity.readOnlySince).toBe(ENDED_AT);
  });

  it.each(["disconnected", "revoked", "gone"])(
    "makes a live peer copy read-only once the host is %s",
    (status) => {
      const identity = connectIdentity(
        ownPeer(peerState({ id: "copy", role: "peer" }), [
          peerState({ id: "host", role: "host", status, updatedAt: ENDED_AT }),
        ]),
      );

      expect(identity.readOnly).toBe(true);
      expect(identity.live).toBe(false);
      expect(identity.counterpart?.id).toBe("host");
      expect(identity.readOnlySince).toBe(ENDED_AT);
    },
  );

  it("keeps the host circle writable after its only peer disconnects", () => {
    const identity = connectIdentity(
      ownPeer(peerState({ id: "host", role: "host" }), [
        peerState({ id: "copy", role: "peer", status: "disconnected" }),
      ]),
    );

    expect(identity.readOnly).toBe(false);
    expect(identity.live).toBe(false);
    expect(identity.counterpart).toBeUndefined();
  });

  it("keeps a peer copy live when another peer leaves", () => {
    const identity = connectIdentity(
      ownPeer(peerState({ id: "copy", role: "peer" }), [
        peerState({ id: "host", role: "host" }),
        peerState({ id: "other", role: "peer", kind: "slack", status: "revoked" }),
      ]),
    );

    expect(identity.readOnly).toBe(false);
    expect(identity.live).toBe(true);
  });
});

describe("withoutReadOnlyCopies", () => {
  it("drops read-only copies and keeps live and unconnected circles", () => {
    const circles = [
      { team: { id: "plain" } },
      { team: { id: "live-copy" } },
      { team: { id: "ended-copy" } },
      { team: { id: "host-gone-copy" } },
      { team: undefined },
    ];
    const connected = [
      {
        id: "live-copy",
        connectPeer: ownPeer(peerState({ id: "a", role: "peer" }), [
          peerState({ id: "a-host", role: "host" }),
        ]),
      },
      {
        id: "ended-copy",
        connectPeer: ownPeer(peerState({ id: "b", role: "peer", status: "disconnected" }), [
          peerState({ id: "b-host", role: "host" }),
        ]),
      },
      {
        id: "host-gone-copy",
        connectPeer: ownPeer(peerState({ id: "c", role: "peer" }), [
          peerState({ id: "c-host", role: "host", status: "gone" }),
        ]),
      },
    ];

    expect(withoutReadOnlyCopies(circles, connected).map(({ team }) => team?.id)).toEqual([
      "plain",
      "live-copy",
      undefined,
    ]);
  });
});

describe("chatPeerProvider", () => {
  it("names the live chat channel over an ended one", () => {
    const peers = [
      { kind: "reintersect", status: "active" },
      { kind: "slack", status: "revoked" },
      { kind: "discord", status: "paused" },
    ];

    expect(chatPeerProvider(peers)).toEqual(Option.some("discord"));
  });

  it("falls back to the newest chat channel once every one has ended", () => {
    const peers = [
      { kind: "slack", status: "revoked" },
      { kind: "discord", status: "disconnected" },
    ];

    expect(chatPeerProvider(peers)).toEqual(Option.some("discord"));
  });

  it("names nothing on a connection between Reintersect workspaces", () => {
    expect(chatPeerProvider([{ kind: "reintersect", status: "active" }])).toEqual(Option.none());
  });
});
