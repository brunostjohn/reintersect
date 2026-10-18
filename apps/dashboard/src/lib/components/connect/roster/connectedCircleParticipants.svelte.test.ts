import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useConnectedCircleParticipants } from "./connectedCircleParticipants.svelte";
import { useReintersectRosterPeers } from "./useReintersectRosterPeers.svelte";

interface Peer {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly rosterCount: number;
  readonly rosterFrozenAt: number | null;
}

interface Connection {
  readonly id: string;
  readonly status: string;
  readonly connection: { readonly status: string; readonly peers: ReadonlyArray<Peer> };
}

const fake = vi.hoisted(() => ({
  own: undefined as Connection | undefined,
  connectionComplete: true,
  connectionStale: false,
  people: [] as ReadonlyArray<{ id: string; displayName: string; avatarUrl: null }>,
  peopleComplete: true,
  peopleStale: false,
  peopleError: undefined as unknown,
}));

vi.mock("@reintersect/zero", () => ({
  CONNECT_ROSTER_LIMIT_MAX: 1000,
  queries: {
    connect: {
      forCircle: (args: unknown) => ({ name: "connection", args }),
      reintersectParticipants: (args: unknown) => ({ name: "people", args }),
    },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getter: () => { name: string } | undefined) => ({
    get current() {
      const query = getter();

      if (query?.name === "connection") return fake.own;
      if (query?.name === "people") return fake.people;

      return undefined;
    },
    get complete() {
      return getter()?.name === "connection" ? fake.connectionComplete : fake.peopleComplete;
    },
    get stale() {
      return getter()?.name === "connection" ? fake.connectionStale : fake.peopleStale;
    },
    get error() {
      return getter()?.name === "people" ? fake.peopleError : undefined;
    },
  }),
}));

const cleanups: Array<() => void> = [];

const mount = <Value>(create: () => Value) => {
  const holder: { current?: Value } = {};

  cleanups.push(
    $effect.root(() => {
      holder.current = create();
    }),
  );
  flushSync();

  if (!holder.current) throw new Error("participant state did not mount");

  return holder.current;
};

const peer = (id: string, kind = "reintersect", status = "active"): Peer => ({
  id,
  kind,
  status,
  rosterCount: 5,
  rosterFrozenAt: null,
});

beforeEach(() => {
  fake.own = {
    id: "own",
    status: "active",
    connection: {
      status: "active",
      peers: [peer("own"), peer("remote-a"), peer("remote-b", "reintersect", "paused")],
    },
  };
  fake.connectionComplete = true;
  fake.connectionStale = false;
  fake.peopleComplete = true;
  fake.peopleStale = false;
  fake.peopleError = undefined;
  fake.people = [{ id: "remote-member", displayName: "Avery Chen", avatarUrl: null }];
});

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => {
    cleanup();
  });
});

describe("connected circle participants", () => {
  it("includes every live remote Reintersect peer but never the local or ended peer", () => {
    fake.own = {
      id: "own",
      status: "active",
      connection: {
        status: "active",
        peers: [
          peer("own"),
          peer("remote-a"),
          peer("remote-b"),
          peer("ended", "reintersect", "disconnected"),
          peer("chat", "slack"),
        ],
      },
    };
    const roster = mount(() => useReintersectRosterPeers(() => "team"));

    expect(roster.peers.map(({ id }) => id)).toEqual(["remote-a", "remote-b"]);
  });

  it("uses distinct actor rows as the Reintersect participant count", () => {
    const participants = mount(() => useConnectedCircleParticipants(() => "team"));

    expect(participants.rows).toEqual(fake.people);
    expect(participants.count).toEqual({ count: 1, capped: false });
  });

  it("does not call an incomplete, stale or failed roster an exact count", () => {
    fake.peopleComplete = false;

    expect(mount(() => useConnectedCircleParticipants(() => "team")).count).toBeUndefined();

    fake.peopleComplete = true;
    fake.peopleStale = true;

    expect(mount(() => useConnectedCircleParticipants(() => "team")).rows).toEqual([]);
    expect(mount(() => useConnectedCircleParticipants(() => "team")).count).toBeUndefined();

    fake.peopleStale = false;
    fake.peopleError = { message: "query failed" };

    expect(mount(() => useConnectedCircleParticipants(() => "team")).count).toBeUndefined();
  });

  it("does not use participants for an old circle or a revoked connection", () => {
    fake.connectionStale = true;

    expect(mount(() => useReintersectRosterPeers(() => "team")).peers).toEqual([]);

    fake.connectionStale = false;
    fake.own = {
      id: "own",
      status: "active",
      connection: { status: "revoked", peers: [peer("remote-a")] },
    };

    expect(mount(() => useConnectedCircleParticipants(() => "team")).rows).toEqual([]);
  });

  it("reports a lower bound when the distinct member count reaches the limit", () => {
    fake.people = Array.from({ length: 1000 }, (_, index) => ({
      id: `member-${index}`,
      displayName: `Member ${index}`,
      avatarUrl: null,
    }));

    expect(mount(() => useConnectedCircleParticipants(() => "team")).count).toEqual({
      count: 999,
      capped: true,
    });
  });

  it("includes live chat-provider counts but not frozen or revoked peers", () => {
    fake.own = {
      id: "own",
      status: "active",
      connection: {
        status: "active",
        peers: [
          peer("own"),
          peer("remote-a"),
          peer("chat", "slack"),
          peer("ended", "discord", "disconnected"),
        ],
      },
    };

    expect(mount(() => useConnectedCircleParticipants(() => "team")).count).toEqual({
      count: 6,
      capped: false,
    });

    fake.own = { ...fake.own, connection: { ...fake.own.connection, status: "revoked" } };

    expect(mount(() => useConnectedCircleParticipants(() => "team")).count).toEqual({
      count: 0,
      capped: false,
    });
  });
});
