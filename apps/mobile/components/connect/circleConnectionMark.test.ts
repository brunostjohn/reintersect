/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import {
  circleConnectionMark,
  circleDetachment,
  circleHeaderTitle,
  connectedHeaderStatus,
} from "./circleConnectionMark";

jest.mock("ics", () => ({ createEvent: jest.fn() }));

type PeerSeed = Partial<OwnConnectPeer> & Pick<OwnConnectPeer, "id" | "role" | "status">;

const peer = (seed: PeerSeed): OwnConnectPeer => ({
  avatarUrl: null,
  disconnectedAt: null,
  displayName: seed.role === "host" ? "Reintersect" : "Sandbox",
  kind: "reintersect",
  organizationId: `org-${seed.id}`,
  statusReason: null,
  updatedAt: 1,
  ...seed,
});

const own = (seed: PeerSeed, siblings: PeerSeed[]): OwnConnectPeer => {
  const self = peer(seed);

  return { ...self, connection: { peers: [self, ...siblings.map(peer)] } };
};

const acme = connectIdentity(
  own({ id: "host", role: "host", status: "active" }, [
    { id: "peer", role: "peer", status: "active" },
  ]),
);
const umbrella = connectIdentity(
  own({ id: "host", role: "host", status: "paused" }, [
    { id: "peer", role: "peer", status: "paused" },
  ]),
);
const initechCopy = connectIdentity(
  own({ id: "peer", role: "peer", status: "disconnected" }, [
    { id: "host", role: "host", status: "active" },
  ]),
);

it("marks a live connection with the counterpart kind", () => {
  expect(circleConnectionMark({ connection: acme })).toEqual({
    kind: "reintersect",
    state: "connected",
  });
  expect(connectedHeaderStatus(acme)).toBe("connected");
});

it("marks a paused connection", () => {
  expect(circleConnectionMark({ connection: umbrella })).toEqual({ state: "paused" });
  expect(connectedHeaderStatus(umbrella)).toBe("paused");
});

it("marks a read-only copy as disconnected", () => {
  expect(initechCopy.readOnly).toBe(true);
  expect(circleConnectionMark({ connection: initechCopy })).toEqual({ state: "disconnected" });
  expect(connectedHeaderStatus(initechCopy)).toBe("disconnected");
});

it("falls back to the detachment, then the external mark", () => {
  expect(circleConnectionMark({ connection: undefined, detached: "ended" })).toEqual({
    state: "ended",
  });
  expect(circleConnectionMark({ connection: undefined, external: true })).toEqual({
    state: "external",
  });
  expect(circleConnectionMark({ connection: undefined })).toBeUndefined();
});

it("tells an ended host apart from one that never connected", () => {
  const joined = { connection: { peers: [{ joinedAt: 5, role: "peer" }] }, status: "active" };
  const pending = { connection: { peers: [{ joinedAt: null, role: "peer" }] }, status: "active" };

  expect(circleDetachment({ hasCounterpart: false, notFound: false, own: joined })).toBe("ended");
  expect(circleDetachment({ hasCounterpart: false, notFound: false, own: pending })).toBe(
    "not_connected",
  );
  expect(
    circleDetachment({ hasCounterpart: false, notFound: false, own: { status: "revoked" } }),
  ).toBe("ended");
  expect(circleDetachment({ hasCounterpart: false, notFound: true, own: undefined })).toBe(
    "not_connected",
  );
  expect(circleDetachment({ hasCounterpart: true, notFound: false, own: joined })).toBeUndefined();
});

it("titles a connected circle with the partner and keeps the circle name as subtitle", () => {
  expect(
    circleHeaderTitle({ connection: acme, external: true, name: "Acme partners", settled: true }),
  ).toEqual({ notConnected: false, subtitle: "Acme partners", title: "Sandbox" });
});

it("shows Not connected only once an external circle's lookup has settled", () => {
  expect(
    circleHeaderTitle({ connection: undefined, external: true, name: "Stark", settled: true }),
  ).toEqual({ notConnected: true, subtitle: undefined, title: "Stark" });
  expect(
    circleHeaderTitle({ connection: undefined, external: true, name: "Stark", settled: false })
      .notConnected,
  ).toBe(false);
  expect(
    circleHeaderTitle({ connection: undefined, external: false, name: "Frens", settled: true })
      .notConnected,
  ).toBe(false);
});
