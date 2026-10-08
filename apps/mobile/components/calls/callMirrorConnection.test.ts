/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { hostsMirrors, mirrorDetached, withoutDetachedMirrors } from "./callMirrorConnection";

jest.mock("ics", () => ({ createEvent: jest.fn() }));

const peer = (id: string, status: string) => ({
  id,
  kind: "reintersect" as const,
  role: "peer" as const,
  status,
  displayName: "Sandbox",
  avatarUrl: null,
  organizationId: null,
  statusReason: null,
  disconnectedAt: null,
  updatedAt: 0,
});

it("treats a mirror as detached once its origin stops sending", () => {
  const live = { readOnly: false, peers: [peer("origin", "active")] };

  expect(mirrorDetached({ originPeerId: "origin", connection: live })).toBe(false);
  expect(
    mirrorDetached({
      originPeerId: "origin",
      connection: { readOnly: false, peers: [peer("origin", "paused")] },
    }),
  ).toBe(false);
  expect(
    mirrorDetached({
      originPeerId: "origin",
      connection: { readOnly: false, peers: [peer("origin", "disconnected")] },
    }),
  ).toBe(true);
  expect(mirrorDetached({ originPeerId: "origin", connection: { ...live, readOnly: true } })).toBe(
    true,
  );
  expect(mirrorDetached({ originPeerId: "origin", connection: undefined })).toBe(true);
});

it("keeps only mirrors whose circle still receives from the origin", () => {
  const own = {
    ...peer("own", "active"),
    role: "host" as const,
    connection: { peers: [peer("own", "active"), peer("origin", "active")] },
  };
  const mirrors = [
    { id: "kept", teamId: "team-1", originPeerId: "origin" },
    { id: "gone", teamId: "team-1", originPeerId: "elsewhere" },
    { id: "unknown", teamId: "team-2", originPeerId: "origin" },
  ];

  expect(
    withoutDetachedMirrors(mirrors, [{ id: "team-1", connectPeer: own }]).map(({ id }) => id),
  ).toEqual(["kept"]);
});

it("only queries mirrors when another Reintersect workspace is connected", () => {
  const own = (peers: ReturnType<typeof peer>[]) =>
    connectIdentity({ ...peer("own", "active"), role: "host", connection: { peers } });

  expect(hostsMirrors(undefined)).toBe(false);
  expect(hostsMirrors(own([peer("own", "active")]))).toBe(false);
  expect(hostsMirrors(own([peer("own", "active"), peer("origin", "active")]))).toBe(true);
});
