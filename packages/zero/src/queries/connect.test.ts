import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { connectCounterpart } from "@reintersect/effect/schema/connect";
import { Array, Effect, Option, pipe } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, queryJoins, runZQL } from "#__test__/index";
import { CONNECT_ROSTER_LIMIT_MAX, connectQueries } from "#queries/connect";
import { eventQueries } from "#queries/events";
import { getConnectRosterPageQuery } from "#queries/index";
import { postQueries } from "#queries/posts";

const HOST_PEER_ID = "peerhostallhands00000001";
const SANDBOX_PEER_ID = "peersandboxmirror0000001";
const SLACK_PEER_ID = "peerslackallhands0000001";
const OTHER_HOST_PEER_ID = "peerhostfabiaonly0000001";
const OTHER_SLACK_PEER_ID = "peerslackfabiaonly000001";
const SANDBOX_TEAM_ID = "teamsandboxmirror0000001";

const sandboxContext = Effect.fn("sandboxContext")(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});

const seedConnections = Effect.fn("seedConnections")(function* () {
  const db = yield* PrismaService;

  const sandbox = yield* sandboxContext();
  const createdAt = new Date();

  yield* db.team.create({
    data: {
      id: SANDBOX_TEAM_ID,
      name: "All hands (Reintersect)",
      emoji: "🤝",
      slug: "all-hands-reintersect",
      orgId: SANDBOX_ORG_ID,
      createdAt,
      head: { create: { createdAt } },
      teamMembers: { create: { memberId: sandbox.memberId, role: "owner" } },
    },
  });

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: "nonce-all-hands" } } },
  });
  const otherConnection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: "nonce-fabia-only" } } },
  });

  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: HOST_PEER_ID,
        connectionId: connection.id,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: ALL_HANDS_TEAM_ID,
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
        createdAt: new Date("2026-09-01T10:00:00.000Z"),
      },
      {
        id: SANDBOX_PEER_ID,
        connectionId: connection.id,
        kind: "reintersect",
        role: "peer",
        status: "active",
        teamId: SANDBOX_TEAM_ID,
        organizationId: SANDBOX_ORG_ID,
        displayName: "Sandbox",
        createdAt: new Date("2026-09-02T10:00:00.000Z"),
      },
      {
        id: SLACK_PEER_ID,
        connectionId: connection.id,
        kind: "slack",
        role: "peer",
        status: "active",
        displayName: "Rocicorp",
        chatChannelName: "reintersect-shared",
        createdAt: new Date("2026-09-03T10:00:00.000Z"),
      },
      {
        id: OTHER_HOST_PEER_ID,
        connectionId: otherConnection.id,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: FABIA_TEAM_ID,
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
      },
      {
        id: OTHER_SLACK_PEER_ID,
        connectionId: otherConnection.id,
        kind: "slack",
        role: "peer",
        status: "active",
        displayName: "Private partner",
      },
    ],
  });

  return { connectionId: connection.id, sandbox };
});

const peerIds = (peers: ReadonlyArray<{ readonly id: string }> | undefined) =>
  pipe(
    peers ?? [],
    Array.map(({ id }) => id),
  );

describe("connect.forCircle", () => {
  it.effect("returns the circle's own peer with every sibling in its connection", () =>
    Effect.gen(function* () {
      yield* seedConnections();

      const result = yield* runZQL(
        connectQueries.forCircle.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: BRUNO_CTX }),
      );

      expect(result?.id).toBe(HOST_PEER_ID);
      expect(peerIds(result?.connection?.peers)).toEqual([
        HOST_PEER_ID,
        SANDBOX_PEER_ID,
        SLACK_PEER_ID,
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides a connected circle from a caller outside that circle", () =>
    Effect.gen(function* () {
      const { sandbox } = yield* seedConnections();

      const outsider = yield* runZQL(
        connectQueries.forCircle.fn({ args: { teamId: FABIA_TEAM_ID }, ctx: BRUNO_CTX }),
      );
      const otherWorkspace = yield* runZQL(
        connectQueries.forCircle.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: sandbox }),
      );

      expect(outsider).toBeUndefined();
      expect(otherWorkspace).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("reaches the host peer from the peer workspace through its own circle", () =>
    Effect.gen(function* () {
      const { sandbox } = yield* seedConnections();

      const result = yield* runZQL(
        connectQueries.forCircle.fn({ args: { teamId: SANDBOX_TEAM_ID }, ctx: sandbox }),
      );

      expect(result?.id).toBe(SANDBOX_PEER_ID);
      expect(peerIds(result?.connection?.peers)).toContain(HOST_PEER_ID);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "carries the conversion deadline and the Slack peer it came from on a converted copy",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { sandbox } = yield* seedConnections();
        const transitionEndsAt = new Date("2026-10-30T10:00:00.000Z");

        yield* db.teamConnectionPeer.update({
          where: { id: SANDBOX_PEER_ID },
          data: { convertedFromPeerId: SLACK_PEER_ID, transitionEndsAt },
        });

        const converted = yield* runZQL(
          connectQueries.forCircle.fn({ args: { teamId: SANDBOX_TEAM_ID }, ctx: sandbox }),
        );
        const host = yield* runZQL(
          connectQueries.forCircle.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: BRUNO_CTX }),
        );

        expect(converted?.transitionEndsAt).toBe(transitionEndsAt.getTime());
        expect(converted?.convertedFromPeer).toMatchObject({
          id: SLACK_PEER_ID,
          kind: "slack",
          displayName: "Rocicorp",
          chatChannelName: "reintersect-shared",
        });
        expect(host?.transitionEndsAt ?? null).toBeNull();
        expect(host?.convertedFromPeer ?? null).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns nothing for a readable circle without a connection", () =>
    Effect.gen(function* () {
      yield* seedConnections();

      const member = yield* runZQL(
        connectQueries.forCircle.fn({ args: { teamId: FABIA_TEAM_ID }, ctx: FABIA_CTX }),
      );
      const unconnected = yield* runZQL(
        connectQueries.forCircle.fn({ args: { teamId: FRENS_TEAM_ID }, ctx: BRUNO_CTX }),
      );

      expect(member?.id).toBe(OTHER_HOST_PEER_ID);
      expect(unconnected).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("connect.externalPerson", () => {
  it.effect("shows a Slack person to the connected circle and to nobody else", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { sandbox } = yield* seedConnections();

      const [connected, unrelated] = yield* Effect.forEach(
        [
          { sourcePeerId: SLACK_PEER_ID, displayName: "Bruno" },
          { sourcePeerId: OTHER_SLACK_PEER_ID, displayName: "Priya" },
        ],
        (actor) =>
          db.actor.create({
            data: {
              kind: "external",
              externalUserId: `U${actor.displayName}`,
              externalWorkspaceName: "Rocicorp",
              ...actor,
            },
          }),
      );
      const byId = (actorId: string, ctx: typeof BRUNO_CTX) =>
        runZQL(connectQueries.externalPerson.fn({ args: { actorId }, ctx }));

      const host = yield* byId(connected.id, BRUNO_CTX);
      const peer = yield* byId(connected.id, sandbox);
      const outsider = yield* byId(unrelated.id, BRUNO_CTX);
      const member = yield* byId(BRUNO_MEMBER_ID, BRUNO_CTX);

      expect(host).toMatchObject({
        id: connected.id,
        displayName: "Bruno",
        sourcePeer: { kind: "slack" },
      });
      expect(peer?.id).toBe(connected.id);
      expect(outsider).toBeUndefined();
      expect(member).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

interface SeedRosterMember {
  readonly peerId: string;
  readonly externalUserId: string;
  readonly displayName: string;
  readonly state?: "present" | "left";
  readonly forgottenAt?: Date;
  readonly isBot?: boolean;
}

const FORGOTTEN_AT = new Date("2026-10-02T10:00:00.000Z");

const ALL_HANDS_ROSTER: ReadonlyArray<SeedRosterMember> = [
  { peerId: SLACK_PEER_ID, externalUserId: "U0GRACE", displayName: "Grace Hopper" },
  { peerId: SLACK_PEER_ID, externalUserId: "U0ADA", displayName: "Ada Lovelace" },
  { peerId: SLACK_PEER_ID, externalUserId: "U0PERCENT", displayName: "100% Ada_L" },
  { peerId: SLACK_PEER_ID, externalUserId: "U0LINUS", displayName: "Linus", state: "left" },
  { peerId: SLACK_PEER_ID, externalUserId: "U0GONE", displayName: "", forgottenAt: FORGOTTEN_AT },
  { peerId: SLACK_PEER_ID, externalUserId: "B0BOT", displayName: "Adabot", isBot: true },
  { peerId: OTHER_SLACK_PEER_ID, externalUserId: "U0PRIYA", displayName: "Priya" },
  { peerId: OTHER_SLACK_PEER_ID, externalUserId: "U0ADA", displayName: "Ada elsewhere" },
];

const seedRoster = Effect.fn("seedRoster")(function* () {
  const db = yield* PrismaService;

  const seeded = yield* seedConnections();

  yield* db.connectChannelMember.createMany({ data: [...ALL_HANDS_ROSTER] });

  return seeded;
});

interface RosterArgs {
  readonly teamId: string;
  readonly peerId: string;
  readonly search?: string;
  readonly limit?: number;
}

const rosterNames = ({ limit = 50, ...args }: RosterArgs, ctx: typeof BRUNO_CTX) =>
  runZQL(connectQueries.roster.fn({ args: { ...args, limit }, ctx })).pipe(
    Effect.map(Array.map(({ displayName }) => displayName)),
  );

const ALL_HANDS_SLACK = { teamId: ALL_HANDS_TEAM_ID, peerId: SLACK_PEER_ID };

describe("connect.roster", () => {
  it.effect("lists the people present by name, without bots, leavers or forgotten people", () =>
    Effect.gen(function* () {
      const { sandbox } = yield* seedRoster();

      const host = yield* rosterNames(ALL_HANDS_SLACK, BRUNO_CTX);
      const peer = yield* rosterNames({ teamId: SANDBOX_TEAM_ID, peerId: SLACK_PEER_ID }, sandbox);

      expect(host).toEqual(["100% Ada_L", "Ada Lovelace", "Grace Hopper"]);
      expect(peer).toEqual(host);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("searches names literally and stops at the limit", () =>
    Effect.gen(function* () {
      yield* seedRoster();

      const ada = yield* rosterNames({ ...ALL_HANDS_SLACK, search: "ada" }, BRUNO_CTX);
      const literal = yield* rosterNames({ ...ALL_HANDS_SLACK, search: "% Ada_" }, BRUNO_CTX);
      const wildcard = yield* rosterNames({ ...ALL_HANDS_SLACK, search: "A_a" }, BRUNO_CTX);
      const firstTwo = yield* rosterNames({ ...ALL_HANDS_SLACK, limit: 2 }, BRUNO_CTX);

      expect(ada).toEqual(["100% Ada_L", "Ada Lovelace"]);
      expect(literal).toEqual(["100% Ada_L"]);
      expect(wildcard).toEqual([]);
      expect(firstTwo).toEqual(["100% Ada_L", "Ada Lovelace"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it("caps the page size the members list can ask for", () => {
    const validate = (limit: number) =>
      connectQueries.roster.validator?.["~standard"].validate({ ...ALL_HANDS_SLACK, limit });

    expect(validate(CONNECT_ROSTER_LIMIT_MAX)).toEqual(
      expect.objectContaining({
        value: expect.objectContaining({ limit: CONNECT_ROSTER_LIMIT_MAX }),
      }),
    );
    expect(validate(CONNECT_ROSTER_LIMIT_MAX + 1)).toEqual(
      expect.objectContaining({ issues: expect.anything() }),
    );
    expect(validate(0)).toEqual(expect.objectContaining({ issues: expect.anything() }));
  });

  it.effect("shows a roster only through a circle on the same connection", () =>
    Effect.gen(function* () {
      const { sandbox } = yield* seedRoster();
      const otherSlack = { teamId: FABIA_TEAM_ID, peerId: OTHER_SLACK_PEER_ID };

      const member = yield* rosterNames(otherSlack, FABIA_CTX);
      const outsider = yield* rosterNames(otherSlack, BRUNO_CTX);
      const otherConnection = yield* rosterNames(
        { teamId: ALL_HANDS_TEAM_ID, peerId: OTHER_SLACK_PEER_ID },
        BRUNO_CTX,
      );
      const otherWorkspace = yield* rosterNames(ALL_HANDS_SLACK, sandbox);
      const hostPeerRoster = yield* rosterNames(
        { teamId: ALL_HANDS_TEAM_ID, peerId: HOST_PEER_ID },
        BRUNO_CTX,
      );

      expect(member).toEqual(["Ada elsewhere", "Priya"]);
      expect(outsider).toEqual([]);
      expect(otherConnection).toEqual([]);
      expect(otherWorkspace).toEqual([]);
      expect(hostPeerRoster).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides the roster from a removed circle member", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedRoster();
      yield* db.teamMember.updateMany({
        where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        data: { disabled: true },
      });

      expect(yield* rosterNames(ALL_HANDS_SLACK, BRUNO_CTX)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each(["disconnected", "revoked", "gone"] as const)(
    "hides the roster once the caller's own peer or the chat peer is %s",
    (status) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { sandbox } = yield* seedRoster();
        const fromSandbox = { teamId: SANDBOX_TEAM_ID, peerId: SLACK_PEER_ID };

        yield* db.teamConnectionPeer.update({ where: { id: SANDBOX_PEER_ID }, data: { status } });

        const ownEnded = yield* rosterNames(fromSandbox, sandbox);
        const hostStill = yield* rosterNames(ALL_HANDS_SLACK, BRUNO_CTX);

        yield* db.teamConnectionPeer.update({ where: { id: SLACK_PEER_ID }, data: { status } });

        const chatEnded = yield* rosterNames(ALL_HANDS_SLACK, BRUNO_CTX);

        expect(ownEnded).toEqual([]);
        expect(hostStill).toHaveLength(3);
        expect(chatEnded).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each(["disconnected", "revoked", "gone"] as const)(
    "keeps a roster frozen when the chat peer became %s, but only for a live circle",
    (status) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { sandbox } = yield* seedRoster();
        const fromSandbox = { teamId: SANDBOX_TEAM_ID, peerId: SLACK_PEER_ID };

        yield* db.teamConnectionPeer.update({
          where: { id: SLACK_PEER_ID },
          data: { status, rosterFrozenAt: new Date("2026-10-01T10:00:00.000Z") },
        });

        const frozen = yield* rosterNames(ALL_HANDS_SLACK, BRUNO_CTX);
        const frozenSearch = yield* rosterNames({ ...ALL_HANDS_SLACK, search: "grace" }, BRUNO_CTX);

        yield* db.teamConnectionPeer.update({ where: { id: SANDBOX_PEER_ID }, data: { status } });

        const ownEnded = yield* rosterNames(fromSandbox, sandbox);

        expect(frozen).toEqual(["100% Ada_L", "Ada Lovelace", "Grace Hopper"]);
        expect(frozenSearch).toEqual(["Grace Hopper"]);
        expect(ownEnded).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

const TIED_ROSTER = [
  {
    id: "rostertiedliskov00000002",
    peerId: SLACK_PEER_ID,
    externalUserId: "U0BARBARA2",
    displayName: "Barbara Liskov",
  },
  {
    id: "rostertiedliskov00000001",
    peerId: SLACK_PEER_ID,
    externalUserId: "U0BARBARA1",
    displayName: "Barbara Liskov",
  },
];

const seedTiedRoster = Effect.fn("seedTiedRoster")(function* () {
  const db = yield* PrismaService;

  const seeded = yield* seedRoster();

  yield* db.connectChannelMember.createMany({ data: TIED_ROSTER });

  return seeded;
});

const mentionNames = ({ limit = 50, ...args }: RosterArgs, ctx: typeof BRUNO_CTX) =>
  runZQL(connectQueries.mentionRoster.fn({ args: { ...args, limit }, ctx })).pipe(
    Effect.map(
      Array.map(({ displayName, isBot }) => (isBot ? `${displayName} (app)` : displayName)),
    ),
  );

describe("connect.mentionRoster", () => {
  it.effect("offers the apps in the channel alongside its people", () =>
    Effect.gen(function* () {
      const { sandbox } = yield* seedRoster();

      const host = yield* mentionNames(ALL_HANDS_SLACK, BRUNO_CTX);
      const search = yield* mentionNames({ ...ALL_HANDS_SLACK, search: "adab" }, BRUNO_CTX);
      const outsider = yield* mentionNames(ALL_HANDS_SLACK, sandbox);

      expect(host).toEqual(["100% Ada_L", "Ada Lovelace", "Adabot (app)", "Grace Hopper"]);
      expect(search).toEqual(["Adabot (app)"]);
      expect(outsider).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

const seedUserGroups = Effect.fn("seedUserGroups")(function* () {
  const db = yield* PrismaService;

  const seeded = yield* seedRoster();

  yield* db.connectChatUserGroup.createMany({
    data: [
      {
        peerId: SLACK_PEER_ID,
        externalGroupId: "S0ONCALL",
        handle: "rocicorp-oncall",
        displayName: "Rocicorp on-call",
      },
      {
        peerId: SLACK_PEER_ID,
        externalGroupId: "S0DESIGN",
        handle: "design",
        displayName: "Design team",
      },
      {
        peerId: OTHER_SLACK_PEER_ID,
        externalGroupId: "S0PRIVATE",
        handle: "partners",
        displayName: "Partners",
      },
    ],
  });

  return seeded;
});

const groupHandles = ({ limit = 50, ...args }: RosterArgs, ctx: typeof BRUNO_CTX) =>
  runZQL(connectQueries.userGroups.fn({ args: { ...args, limit }, ctx })).pipe(
    Effect.map(Array.map(({ handle }) => handle)),
  );

describe("connect.userGroups", () => {
  it.effect("lists a live Slack peer's user groups by handle and searches handle and name", () =>
    Effect.gen(function* () {
      const { sandbox } = yield* seedUserGroups();

      const host = yield* groupHandles(ALL_HANDS_SLACK, BRUNO_CTX);
      const peer = yield* groupHandles({ teamId: SANDBOX_TEAM_ID, peerId: SLACK_PEER_ID }, sandbox);
      const byHandle = yield* groupHandles({ ...ALL_HANDS_SLACK, search: "oncall" }, BRUNO_CTX);
      const byName = yield* groupHandles({ ...ALL_HANDS_SLACK, search: "team" }, BRUNO_CTX);

      expect(host).toEqual(["design", "rocicorp-oncall"]);
      expect(peer).toEqual(host);
      expect(byHandle).toEqual(["rocicorp-oncall"]);
      expect(byName).toEqual(["design"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("shows user groups only through a live circle on the same connection", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { sandbox } = yield* seedUserGroups();

      const otherConnection = yield* groupHandles(
        { teamId: ALL_HANDS_TEAM_ID, peerId: OTHER_SLACK_PEER_ID },
        BRUNO_CTX,
      );
      const otherWorkspace = yield* groupHandles(ALL_HANDS_SLACK, sandbox);

      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { status: "disconnected", rosterFrozenAt: new Date("2026-10-01T10:00:00.000Z") },
      });

      const ended = yield* groupHandles(ALL_HANDS_SLACK, BRUNO_CTX);

      expect(otherConnection).toEqual([]);
      expect(otherWorkspace).toEqual([]);
      expect(ended).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

type RosterPageArgs = Parameters<typeof connectQueries.rosterPage.fn>[0]["args"];

interface RosterRow {
  readonly id: string;
  readonly displayName: string;
}

const rosterPage = (
  args: Omit<RosterPageArgs, "teamId" | "peerId"> & Partial<RosterPageArgs>,
  ctx: typeof BRUNO_CTX = BRUNO_CTX,
) => runZQL(connectQueries.rosterPage.fn({ args: { ...ALL_HANDS_SLACK, ...args }, ctx }));

const cursorAfter = (rows: ReadonlyArray<RosterRow>) =>
  pipe(
    Array.last(rows),
    Option.map(({ id, displayName }) => ({ id, displayName })),
    Option.getOrNull,
  );

const labels = (rows: ReadonlyArray<RosterRow>) =>
  Array.map(rows, ({ id, displayName }) => (displayName === "Barbara Liskov" ? id : displayName));

describe("connect.rosterPage", () => {
  it.effect("pages forward by name, breaking ties by id across a page edge", () =>
    Effect.gen(function* () {
      yield* seedTiedRoster();

      const first = yield* rosterPage({ dir: "forward", limit: 3, start: null });
      const second = yield* rosterPage({ dir: "forward", limit: 3, start: cursorAfter(first) });
      const third = yield* rosterPage({ dir: "forward", limit: 3, start: cursorAfter(second) });

      expect(labels(first)).toEqual(["100% Ada_L", "Ada Lovelace", "rostertiedliskov00000001"]);
      expect(labels(second)).toEqual(["rostertiedliskov00000002", "Grace Hopper"]);
      expect(third).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("pages backward from a cursor, nearest row first", () =>
    Effect.gen(function* () {
      yield* seedTiedRoster();

      const all = yield* rosterPage({ dir: "forward", limit: 50, start: null });
      const grace = cursorAfter(all);
      const before = yield* rosterPage({ dir: "backward", limit: 2, start: grace });
      const fromEnd = yield* rosterPage({ dir: "backward", limit: 1, start: null });

      expect(labels(before)).toEqual(["rostertiedliskov00000002", "rostertiedliskov00000001"]);
      expect(labels(fromEnd)).toEqual(["Grace Hopper"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps the search across pages", () =>
    Effect.gen(function* () {
      yield* seedTiedRoster();

      const first = yield* rosterPage({ search: "liskov", dir: "forward", limit: 1, start: null });
      const second = yield* rosterPage({
        search: "liskov",
        dir: "forward",
        limit: 1,
        start: cursorAfter(first),
      });
      const third = yield* rosterPage({
        search: "liskov",
        dir: "forward",
        limit: 1,
        start: cursorAfter(second),
      });

      expect(labels(first)).toEqual(["rostertiedliskov00000001"]);
      expect(labels(second)).toEqual(["rostertiedliskov00000002"]);
      expect(third).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("shows pages only through a live circle on the same connection", () =>
    Effect.gen(function* () {
      const { sandbox } = yield* seedTiedRoster();
      const page = { dir: "forward", limit: 50, start: null } as const;

      const fromSandbox = yield* rosterPage({ ...page, teamId: SANDBOX_TEAM_ID }, sandbox);
      const otherWorkspace = yield* rosterPage(page, sandbox);
      const outsider = yield* rosterPage(
        { ...page, teamId: FABIA_TEAM_ID, peerId: OTHER_SLACK_PEER_ID },
        BRUNO_CTX,
      );

      expect(fromSandbox).toHaveLength(5);
      expect(otherWorkspace).toEqual([]);
      expect(outsider).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it("requires a cursor that carries the name it orders by", () => {
    const validate = (start: unknown) =>
      connectQueries.rosterPage.validator?.["~standard"].validate({
        ...ALL_HANDS_SLACK,
        dir: "forward",
        limit: 50,
        start,
      });

    expect(validate({ id: "row-1", displayName: "Ada" })).toEqual(
      expect.objectContaining({
        value: expect.objectContaining({ start: { id: "row-1", displayName: "Ada" } }),
      }),
    );
    expect(validate({ id: "row-1" })).toEqual(
      expect.objectContaining({ issues: expect.anything() }),
    );
    expect(validate(null)).toEqual(
      expect.objectContaining({ value: expect.objectContaining({ start: null }) }),
    );
  });

  it("builds the page query in one canonical key order", () => {
    const query = getConnectRosterPageQuery({
      start: null,
      limit: 50,
      dir: "forward",
      search: "ada",
      peerId: SLACK_PEER_ID,
      teamId: ALL_HANDS_TEAM_ID,
    });

    expect(JSON.stringify(query.args)).toBe(
      JSON.stringify({
        teamId: ALL_HANDS_TEAM_ID,
        peerId: SLACK_PEER_ID,
        search: "ada",
        dir: "forward",
        limit: 50,
        start: null,
      }),
    );
  });
});

describe("connect.rosterMember", () => {
  it.effect("finds one roster row only where the page would show it", () =>
    Effect.gen(function* () {
      const { sandbox } = yield* seedTiedRoster();
      const id = "rostertiedliskov00000001";
      const member = (
        args: Partial<Parameters<typeof connectQueries.rosterMember.fn>[0]["args"]>,
        ctx: typeof BRUNO_CTX,
      ) =>
        runZQL(connectQueries.rosterMember.fn({ args: { ...ALL_HANDS_SLACK, id, ...args }, ctx }));

      const found = yield* member({}, BRUNO_CTX);
      const searched = yield* member({ search: "barb" }, BRUNO_CTX);
      const unmatched = yield* member({ search: "grace" }, BRUNO_CTX);
      const otherWorkspace = yield* member({}, sandbox);
      const outsider = yield* member({ teamId: FABIA_TEAM_ID }, FABIA_CTX);

      expect(found).toMatchObject({ id, displayName: "Barbara Liskov" });
      expect(searched?.id).toBe(id);
      expect(unmatched).toBeUndefined();
      expect(otherWorkspace).toBeUndefined();
      expect(outsider).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("connect.mine", () => {
  it.effect("lists only the caller's connected circles with the other party", () =>
    Effect.gen(function* () {
      const { sandbox } = yield* seedConnections();

      const hostSide = yield* runZQL(connectQueries.mine.fn({ args: undefined, ctx: BRUNO_CTX }));
      const peerSide = yield* runZQL(connectQueries.mine.fn({ args: undefined, ctx: sandbox }));

      expect(peerIds(hostSide)).toEqual([ALL_HANDS_TEAM_ID]);
      expect(peerIds(peerSide)).toEqual([SANDBOX_TEAM_ID]);

      const peerCounterpart = pipe(
        Array.head(peerSide),
        Option.flatMap((team) => Option.fromNullable(team.connectPeer)),
        Option.flatMap((peer) =>
          connectCounterpart({ ownPeerId: peer.id, peers: peer.connection?.peers ?? [] }),
        ),
        Option.map(({ id }) => id),
      );
      const hostCounterpart = pipe(
        Array.head(hostSide),
        Option.flatMap((team) => Option.fromNullable(team.connectPeer)),
        Option.flatMap((peer) =>
          connectCounterpart({ ownPeerId: peer.id, peers: peer.connection?.peers ?? [] }),
        ),
        Option.map(({ id }) => id),
      );

      expect(peerCounterpart).toEqual(Option.some(HOST_PEER_ID));
      expect(hostCounterpart).toEqual(Option.some(SANDBOX_PEER_ID));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("drops a host circle once no peer is live", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConnections();
      yield* db.teamConnectionPeer.updateMany({
        where: { id: { in: [SANDBOX_PEER_ID, SLACK_PEER_ID] } },
        data: { status: "disconnected" },
      });

      const hostSide = yield* runZQL(connectQueries.mine.fn({ args: undefined, ctx: BRUNO_CTX }));

      expect(hostSide).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each(["disconnected", "revoked", "gone"] as const)(
    "keeps a %s peer copy with its status and the host's identity",
    (status) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { sandbox } = yield* seedConnections();

        yield* db.teamConnectionPeer.update({ where: { id: SANDBOX_PEER_ID }, data: { status } });

        const peerSide = yield* runZQL(connectQueries.mine.fn({ args: undefined, ctx: sandbox }));
        const ownPeer = pipe(
          Array.head(peerSide),
          Option.flatMap((team) => Option.fromNullable(team.connectPeer)),
        );
        const counterpart = pipe(
          ownPeer,
          Option.flatMap((peer) =>
            connectCounterpart({ ownPeerId: peer.id, peers: peer.connection?.peers ?? [] }),
          ),
          Option.map(({ id }) => id),
        );

        expect(peerIds(peerSide)).toEqual([SANDBOX_TEAM_ID]);
        expect(Option.map(ownPeer, (peer) => peer.status)).toEqual(Option.some(status));
        expect(counterpart).toEqual(Option.some(HOST_PEER_ID));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("leaves out a circle whose own peer row is still invited", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { sandbox } = yield* seedConnections();

      yield* db.teamConnectionPeer.update({
        where: { id: SANDBOX_PEER_ID },
        data: { status: "invited" },
      });

      const peerSide = yield* runZQL(connectQueries.mine.fn({ args: undefined, ctx: sandbox }));

      expect(peerSide).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

const seedReplicas = Effect.fn("seedReplicas")(function* () {
  const db = yield* PrismaService;

  const { connectionId, sandbox } = yield* seedConnections();

  const comment = yield* db.teamMessageBoardPostComment.create({
    data: {
      postId: ALL_HANDS_DISCUSSION_POST_ID,
      authorId: BRUNO_CTX.memberId,
      content: { type: "doc", content: [] },
    },
  });
  const eventId = createUlid(Date.now());

  yield* db.teamMessageBoardPostEvent.create({
    data: {
      id: eventId,
      kind: "reply",
      rootPostId: ALL_HANDS_DISCUSSION_POST_ID,
      sortPath: eventId,
      replyId: comment.id,
    },
  });
  yield* db.connectObject.createMany({
    data: [
      {
        id: "objectdiscussionpost0001",
        connectionId,
        originPeerId: HOST_PEER_ID,
        kind: "post",
        originRowId: ALL_HANDS_DISCUSSION_POST_ID,
      },
      {
        id: "objectretropost000000001",
        connectionId,
        originPeerId: HOST_PEER_ID,
        kind: "post",
        originRowId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
      },
      {
        id: "objectdiscussionreply001",
        connectionId,
        originPeerId: HOST_PEER_ID,
        kind: "reply",
        originRowId: comment.id,
      },
    ],
  });
  yield* db.connectReplica.createMany({
    data: [
      {
        id: "replicadiscussionpost001",
        objectId: "objectdiscussionpost0001",
        peerId: SLACK_PEER_ID,
        postId: ALL_HANDS_DISCUSSION_POST_ID,
        chatMessageId: "1759000000.000100",
      },
      {
        id: "replicaretropost00000001",
        objectId: "objectretropost000000001",
        peerId: SLACK_PEER_ID,
        postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        chatMessageId: "1759000000.000200",
      },
      {
        id: "replicadiscussionreply01",
        objectId: "objectdiscussionreply001",
        peerId: SLACK_PEER_ID,
        commentId: comment.id,
        chatMessageId: "1759000000.000300",
      },
    ],
  });

  return { commentId: comment.id, eventId, sandbox };
});

describe("posts.thisPost connect replica", () => {
  it.effect("relates the root post's replica and leaves an unshared post without one", () =>
    Effect.gen(function* () {
      yield* seedReplicas();

      const shared = yield* runZQL(
        postQueries.thisPost.fn({ args: { postId: ALL_HANDS_DISCUSSION_POST_ID }, ctx: BRUNO_CTX }),
      );
      const unshared = yield* runZQL(
        postQueries.thisPost.fn({ args: { postId: DECISION_DEMO_POST_ID }, ctx: BRUNO_CTX }),
      );

      expect(shared?.connectReplica).toMatchObject({
        id: "replicadiscussionpost001",
        state: "live",
      });
      expect(unshared?.id).toBe(DECISION_DEMO_POST_ID);
      expect(unshared?.connectReplica ?? null).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("conversation events connect replica", () => {
  it.effect("relates each reply's replica on the page and singular row queries", () =>
    Effect.gen(function* () {
      const { commentId, eventId } = yield* seedReplicas();
      const scope = { postId: ALL_HANDS_DISCUSSION_POST_ID, teamId: ALL_HANDS_TEAM_ID };

      const page = yield* runZQL(
        eventQueries.conversationEvents.fn({
          args: { ...scope, limit: 50, dir: "backward", start: null },
          ctx: BRUNO_CTX,
        }),
      );
      const byId = yield* runZQL(
        eventQueries.conversationEventById.fn({ args: { ...scope, id: eventId }, ctx: BRUNO_CTX }),
      );
      const byReplyId = yield* runZQL(
        eventQueries.conversationEventByReplyId.fn({
          args: { ...scope, replyId: commentId },
          ctx: BRUNO_CTX,
        }),
      );
      const byRowKey = yield* runZQL(
        eventQueries.conversationEventByRowKey.fn({
          args: { ...scope, rowKey: commentId },
          ctx: BRUNO_CTX,
        }),
      );
      const pageRow = Array.findFirst(page, ({ replyId }) => replyId === commentId);

      for (const row of [Option.getOrUndefined(pageRow), byId, byReplyId, byRowKey]) {
        expect(row?.reply?.connectReplica).toMatchObject({
          id: "replicadiscussionreply01",
          state: "live",
        });
      }
      expect(
        Array.filter(
          page,
          ({ reply, replyId }) => replyId !== commentId && (reply?.connectReplica ?? null) !== null,
        ),
      ).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

const reiRoster = (ctx: typeof BRUNO_CTX, overrides: Partial<RosterArgs> = {}) =>
  runZQL(
    connectQueries.reintersectRoster.fn({
      args: { teamId: ALL_HANDS_TEAM_ID, peerId: SANDBOX_PEER_ID, limit: 50, ...overrides },
      ctx,
    }),
  );

const reintersectCursorAfter = (
  rows: ReadonlyArray<{ readonly id: string; readonly displayName: string | null }>,
) =>
  pipe(
    Array.last(rows),
    Option.map(({ id, displayName }) => ({ id, displayName })),
    Option.getOrNull,
  );

describe("connect.reintersectRoster", () => {
  it.effect("returns only projected actors for active members of the connected circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { sandbox } = yield* seedConnections();
      const rows = yield* reiRoster(BRUNO_CTX);
      const [actor] = rows;

      expect(rows).toHaveLength(1);
      expect(actor).toMatchObject({
        id: sandbox.memberId,
        kind: "member",
        displayName: "Bruno St John",
      });
      expect(actor).not.toHaveProperty("member");
      expect(actor).not.toHaveProperty("user");
      expect(yield* reiRoster(BRUNO_CTX, { search: "not a name" })).toEqual([]);

      yield* db.user.update({ where: { id: BRUNO_USER_ID }, data: { name: "Updated Name" } });

      expect((yield* reiRoster(BRUNO_CTX, { search: "updated" }))[0]?.displayName).toBe(
        "Updated Name",
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("requires the caller's active session and a circle on the same connection", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { sandbox } = yield* seedConnections();

      expect(yield* reiRoster(sandbox)).toEqual([]);
      expect(yield* reiRoster(BRUNO_CTX, { peerId: OTHER_HOST_PEER_ID })).toEqual([]);
      expect(yield* reiRoster(BRUNO_CTX, { teamId: FABIA_TEAM_ID, peerId: HOST_PEER_ID })).toEqual(
        [],
      );
      expect(yield* reiRoster({ ...BRUNO_CTX, orgId: SANDBOX_ORG_ID })).toEqual([]);

      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

      expect(yield* reiRoster(BRUNO_CTX)).toEqual([]);

      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: false } });
      yield* db.teamMember.updateMany({
        where: { teamId: ALL_HANDS_TEAM_ID, memberId: BRUNO_MEMBER_ID },
        data: { disabled: true },
      });

      expect(yield* reiRoster(BRUNO_CTX)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides removed and deactivated targets and ended connections", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { sandbox, connectionId } = yield* seedConnections();
      yield* db.member.update({ where: { id: sandbox.memberId }, data: { deactivated: true } });

      expect(yield* reiRoster(BRUNO_CTX)).toEqual([]);

      yield* db.member.update({ where: { id: sandbox.memberId }, data: { deactivated: false } });
      yield* db.teamMember.updateMany({
        where: { teamId: SANDBOX_TEAM_ID },
        data: { disabled: true },
      });

      expect(yield* reiRoster(BRUNO_CTX)).toEqual([]);

      yield* db.teamMember.updateMany({
        where: { teamId: SANDBOX_TEAM_ID },
        data: { disabled: false },
      });
      yield* db.teamConnectionPeer.update({
        where: { id: SANDBOX_PEER_ID },
        data: { status: "disconnected" },
      });

      expect(yield* reiRoster(BRUNO_CTX)).toEqual([]);

      yield* db.teamConnectionPeer.update({
        where: { id: SANDBOX_PEER_ID },
        data: { status: "active" },
      });
      yield* db.teamConnection.update({ where: { id: connectionId }, data: { status: "revoked" } });

      expect(yield* reiRoster(BRUNO_CTX)).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("connect.roster plan", () => {
  it("gates every roster query on its peer with plain exists pinned by key, never a peer scalar", () => {
    const filter = { teamId: "team-1", peerId: "peer-1" };
    const rosters = [
      queryJoins(connectQueries.roster.fn({ args: { ...filter, limit: 50 }, ctx: BRUNO_CTX })),
      queryJoins(
        connectQueries.rosterPage.fn({
          args: { ...filter, limit: 50, dir: "forward", start: null },
          ctx: BRUNO_CTX,
        }),
      ),
      queryJoins(
        connectQueries.rosterMember.fn({ args: { ...filter, id: "member-1" }, ctx: BRUNO_CTX }),
      ),
    ];

    for (const joins of rosters) {
      const at = (path: string) => joins.find((join) => join.path === path);

      expect(at("connectChannelMember>peer")).toMatchObject({ scalar: undefined, pins: ["id"] });
      expect(at("connectChannelMember>peer>connection")?.scalar).toBeUndefined();
      expect(at("connectChannelMember>peer>connection>peers")).toMatchObject({
        scalar: undefined,
        pins: ["teamId"],
      });
      expect(at("connectChannelMember>peer>connection>peers>team")?.scalar).toBe(true);
    }
  });
});

describe("connected Reintersect participant lists", () => {
  it.effect("removes public-circle leavers from every participant query", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { sandbox } = yield* seedConnections();
      yield* db.teamMember.updateMany({
        where: { teamId: SANDBOX_TEAM_ID, memberId: sandbox.memberId },
        data: { joinedAt: null },
      });

      expect(yield* reiRoster(BRUNO_CTX)).toEqual([]);
      expect(
        yield* runZQL(
          connectQueries.reintersectParticipants.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, limit: 50 },
            ctx: BRUNO_CTX,
          }),
        ),
      ).toEqual([]);
      expect(
        yield* runZQL(
          connectQueries.reintersectRosterPage.fn({
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              peerId: SANDBOX_PEER_ID,
              limit: 50,
              dir: "forward",
              start: null,
            },
            ctx: BRUNO_CTX,
          }),
        ),
      ).toEqual([]);
      expect(
        yield* runZQL(
          connectQueries.reintersectRosterMember.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, peerId: SANDBOX_PEER_ID, id: sandbox.memberId },
            ctx: BRUNO_CTX,
          }),
        ),
      ).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("preserves a nullable actor display name in the page cursor", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { sandbox } = yield* seedConnections();
      yield* db.actor.update({ where: { id: sandbox.memberId }, data: { displayName: null } });

      const filter = {
        teamId: ALL_HANDS_TEAM_ID,
        peerId: SANDBOX_PEER_ID,
        dir: "forward" as const,
        limit: 1,
      };
      const first = yield* runZQL(
        connectQueries.reintersectRosterPage.fn({
          args: { ...filter, start: null },
          ctx: BRUNO_CTX,
        }),
      );
      const second = yield* runZQL(
        connectQueries.reintersectRosterPage.fn({
          args: { ...filter, start: reintersectCursorAfter(first) },
          ctx: BRUNO_CTX,
        }),
      );

      expect(first).toHaveLength(1);
      expect(first[0]?.displayName).toBeNull();
      expect(second).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("pages projected actors with stable name ties and filters single rows", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedConnections();
      yield* Effect.forEach(["rei-roster-a", "rei-roster-b"], (id) =>
        db.member.create({
          data: {
            id,
            organization: { connect: { id: SANDBOX_ORG_ID } },
            role: "member",
            user: {
              create: { id, name: "Ada Lovelace", email: `${id}@example.com`, emailVerified: true },
            },
            teamMember: { create: { teamId: SANDBOX_TEAM_ID, role: "member" } },
            actor: { create: { id, kind: "member" } },
          },
        }),
      );

      const filter = { teamId: ALL_HANDS_TEAM_ID, peerId: SANDBOX_PEER_ID };
      const first = yield* runZQL(
        connectQueries.reintersectRosterPage.fn({
          args: { ...filter, dir: "forward", limit: 1, start: null, search: "ada" },
          ctx: BRUNO_CTX,
        }),
      );
      const second = yield* runZQL(
        connectQueries.reintersectRosterPage.fn({
          args: {
            ...filter,
            dir: "forward",
            limit: 1,
            start: reintersectCursorAfter(first),
            search: "ada",
          },
          ctx: BRUNO_CTX,
        }),
      );
      const previous = yield* runZQL(
        connectQueries.reintersectRosterPage.fn({
          args: { ...filter, dir: "backward", limit: 1, start: reintersectCursorAfter(second) },
          ctx: BRUNO_CTX,
        }),
      );

      expect(first.map(({ id }) => id)).toEqual(["rei-roster-a"]);
      expect(second.map(({ id }) => id)).toEqual(["rei-roster-b"]);
      expect(previous).toEqual(first);
      expect(first[0]).not.toHaveProperty("member");
      expect(first[0]).not.toHaveProperty("user");
      expect(
        yield* runZQL(
          connectQueries.reintersectRosterMember.fn({
            args: { ...filter, id: "rei-roster-a" },
            ctx: BRUNO_CTX,
          }),
        ),
      ).toEqual(first[0]);
      expect(
        yield* runZQL(
          connectQueries.reintersectRosterMember.fn({
            args: { ...filter, id: "rei-roster-a", search: "missing" },
            ctx: BRUNO_CTX,
          }),
        ),
      ).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("counts distinct actors across connected circles and hides revoked access", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { sandbox, connectionId } = yield* seedConnections();
      yield* db.team.create({
        data: {
          id: "second-connected-circle",
          name: "Second connected circle",
          slug: "second-connected-circle",
          emoji: "🤝",
          orgId: SANDBOX_ORG_ID,
          teamMembers: { create: { memberId: sandbox.memberId, role: "member" } },
          connectPeer: {
            create: {
              id: "second-connected-peer",
              connectionId,
              kind: "reintersect",
              role: "peer",
              status: "active",
              organizationId: SANDBOX_ORG_ID,
              displayName: "Second peer",
            },
          },
        },
      });
      const query = (ctx: typeof BRUNO_CTX) =>
        runZQL(
          connectQueries.reintersectParticipants.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, limit: 50 },
            ctx,
          }),
        );

      expect((yield* query(BRUNO_CTX)).map(({ id }) => id)).toEqual([sandbox.memberId]);
      expect(yield* query(sandbox)).toEqual([]);

      yield* db.teamMember.updateMany({
        where: { teamId: SANDBOX_TEAM_ID, memberId: sandbox.memberId },
        data: { joinedAt: null },
      });

      expect(yield* reiRoster(BRUNO_CTX)).toEqual([]);
      expect(yield* query(BRUNO_CTX)).toHaveLength(1);

      yield* db.teamConnection.update({ where: { id: connectionId }, data: { status: "paused" } });

      expect(yield* query(BRUNO_CTX)).toHaveLength(1);

      yield* db.teamConnection.update({ where: { id: connectionId }, data: { status: "revoked" } });

      expect(yield* query(BRUNO_CTX)).toEqual([]);
      expect(
        yield* runZQL(
          connectQueries.reintersectRosterPage.fn({
            args: {
              teamId: ALL_HANDS_TEAM_ID,
              peerId: SANDBOX_PEER_ID,
              limit: 10,
              dir: "forward",
              start: null,
            },
            ctx: BRUNO_CTX,
          }),
        ),
      ).toEqual([]);
      expect(
        yield* runZQL(
          connectQueries.reintersectRosterMember.fn({
            args: { teamId: ALL_HANDS_TEAM_ID, peerId: SANDBOX_PEER_ID, id: sandbox.memberId },
            ctx: BRUNO_CTX,
          }),
        ),
      ).toBeUndefined();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
