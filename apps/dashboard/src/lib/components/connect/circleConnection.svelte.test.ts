import type { ConnectPeerState, OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCircleConnection } from "./circleConnection.svelte";

const { FakeQuery } = vi.hoisted(() => {
  class Query {
    current = $state.raw<OwnConnectPeer | undefined>(undefined);
    complete = $state(false);
  }

  return { FakeQuery: Query };
});

vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => query }));

const query = new FakeQuery();

vi.mock("@reintersect/zero", () => ({ queries: { connect: { forCircle: vi.fn() } } }));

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
  updatedAt: 1,
  ...overrides,
});

const readOnlyCopy = (): OwnConnectPeer => {
  const own = peerState({ id: "copy", role: "peer", status: "disconnected" });

  return { ...own, connection: { peers: [own, peerState({ id: "host", role: "host" })] } };
};

const readConnection = () => {
  const holder: { connection?: ReturnType<typeof useCircleConnection> } = {};
  const cleanup = $effect.root(() => {
    holder.connection = useCircleConnection(() => "team-1");
  });

  if (holder.connection === undefined) throw new Error("connection was not created");

  return { connection: holder.connection, cleanup };
};

afterEach(() => {
  query.current = undefined;
  query.complete = false;
});

describe("useCircleConnection", () => {
  it("is not writable while the connection query is still loading", () => {
    const { connection, cleanup } = readConnection();

    expect(connection.readOnly).toBe(false);
    expect(connection.writable).toBe(false);
    cleanup();
  });

  it("is writable once the query completes without a connection", () => {
    const { connection, cleanup } = readConnection();

    query.complete = true;

    expect(connection.writable).toBe(true);
    cleanup();
  });

  it("is read-only from cached rows before the query completes", () => {
    const { connection, cleanup } = readConnection();

    query.current = readOnlyCopy();

    expect(connection.readOnly).toBe(true);
    expect(connection.writable).toBe(false);

    query.complete = true;

    expect(connection.writable).toBe(false);
    cleanup();
  });

  it("follows the host only as a live guest of a live host", () => {
    const { connection, cleanup } = readConnection();
    const guest = peerState({ id: "guest", role: "peer" });
    const host = peerState({ id: "host", role: "host" });

    expect(connection.followsHost).toBe(false);

    query.current = { ...guest, connection: { peers: [guest, host] } };

    expect(connection.followsHost).toBe(true);

    query.current = { ...host, connection: { peers: [host, guest] } };

    expect(connection.followsHost).toBe(false);

    query.current = readOnlyCopy();

    expect(connection.followsHost).toBe(false);
    cleanup();
  });
});
