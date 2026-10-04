import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import {
  externalPersonName,
  loadReintersectWorkspaces,
  localPersonName,
} from "#connect/slack/names";
import {
  CONNECTION_ID,
  HOST_PEER_ID,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";

const HOST = { id: "host-peer", displayName: "Reintersect" };

const SHARED = {
  shared: true,
  names: new Map([
    ["host-peer", "Reintersect"],
    ["sandbox-peer", "Sandbox"],
  ]),
};

const FORMER = {
  shared: false,
  names: new Map([
    ["host-peer", "Reintersect"],
    ["sandbox-peer", "Sandbox"],
  ]),
};

describe("localPersonName", () => {
  it("adds the workspace only while two Reintersect workspaces share the channel", () => {
    expect(localPersonName({ name: "Ada", workspaces: SHARED, sourcePeer: HOST })).toBe(
      "Ada · Reintersect",
    );
    expect(localPersonName({ name: "Ada", workspaces: FORMER, sourcePeer: HOST })).toBe("Ada");
  });
});

describe("externalPersonName", () => {
  it("always names people from another Reintersect workspace with that workspace", () => {
    expect(
      externalPersonName({
        name: "Grace",
        sourcePeerId: "sandbox-peer",
        externalWorkspaceName: "Sandbox Labs",
        workspaces: FORMER,
      }),
    ).toBe("Grace · Sandbox Labs");
    expect(
      externalPersonName({
        name: "Grace",
        sourcePeerId: "sandbox-peer",
        externalWorkspaceName: "Sandbox Labs",
        workspaces: SHARED,
      }),
    ).toBe("Grace · Sandbox Labs");
    expect(
      externalPersonName({
        name: "Grace",
        sourcePeerId: "sandbox-peer",
        externalWorkspaceName: null,
        workspaces: SHARED,
      }),
    ).toBe("Grace · Sandbox");
  });

  it("leaves Slack people with their plain name", () => {
    expect(
      externalPersonName({
        name: "Linus",
        sourcePeerId: "slack-peer",
        externalWorkspaceName: "Acme",
        workspaces: SHARED,
      }),
    ).toBe("Linus");
  });
});

describe("loadReintersectWorkspaces", () => {
  it.effect("shares names while two Reintersect peers are live and keeps every name after", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConnection;

      const both = yield* loadReintersectWorkspaces(CONNECTION_ID);

      yield* db.teamConnectionPeer.update({
        where: { id: TARGET_PEER_ID },
        data: { status: "disconnected" },
      });

      const hostOnly = yield* loadReintersectWorkspaces(CONNECTION_ID);

      expect(both).toStrictEqual({
        shared: true,
        names: new Map([
          [HOST_PEER_ID, "Host"],
          [TARGET_PEER_ID, "Peer"],
        ]),
      });
      expect(hostOnly.shared).toBe(false);
      expect(hostOnly.names.has(TARGET_PEER_ID)).toBe(true);
      expect(hostOnly.names.has(SLACK_PEER_ID)).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
