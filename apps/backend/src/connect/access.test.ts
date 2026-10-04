import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ConnectAlreadyConnectedError,
  ConnectConnectionNotFoundError,
  ConnectDisabledError,
} from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { UnauthorizedError } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { assertCircleNotConnected, loadConnectionForAdmin } from "./access";
import { createInvite } from "./invite";
import { joinAsReintersectPeer } from "./join";
import { createHostConnection } from "./peers";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  FABIA_PAID,
  sandboxBrunoPaid,
  seedHostCircle,
} from "./testFixtures";

const flagState = vi.hoisted(() => ({ enabled: true }));

vi.mock("./flag", () => ({
  connectEnabled: () => Effect.succeed(flagState.enabled),
}));

const TestLayer = createServerTestLayer({ seed: true });

const UNAUTHORIZED = Exit.fail(
  new UnauthorizedError({ message: "Only circle admins and owners can manage its connections" }),
);

const seedConnection = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  const { connection, invite } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "days30",
  });

  return { teamId, connectionId: connection.id, token: invite.token };
});

describe("connect access", () => {
  it.effect("loads the connection with its secret for a circle admin", () =>
    Effect.gen(function* () {
      const { teamId, connectionId } = yield* seedConnection;

      const loaded = yield* loadConnectionForAdmin(connectionId);

      expect(loaded.connection.id).toBe(connectionId);
      expect(loaded.ownPeer).toMatchObject({ role: "host", teamId, status: "active" });
      expect(loaded.connection.secret.linkNonce.length).toBeGreaterThan(0);
    }).pipe(Effect.provideService(CurrentPaid, BRUNO_PAID), Effect.provide(TestLayer)),
  );

  it.effect("rejects circle members who are not admins", () =>
    Effect.gen(function* () {
      const { connectionId } = yield* seedConnection;

      const exit = yield* Effect.exit(
        loadConnectionForAdmin(connectionId).pipe(Effect.provideService(CurrentPaid, FABIA_PAID)),
      );

      expect(exit).toStrictEqual(UNAUTHORIZED);
    }).pipe(Effect.provideService(CurrentPaid, BRUNO_PAID), Effect.provide(TestLayer)),
  );

  it.effect("resolves the live peer of a workspace that rejoined after disconnecting", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, token } = yield* seedConnection;
      const partner = yield* sandboxBrunoPaid;

      const first = yield* joinAsReintersectPeer({ token, paid: partner });

      yield* db.teamConnectionPeer.update({
        where: { id: first.peerId },
        data: { status: "disconnected", disconnectedAt: new Date() },
      });

      const fresh = yield* createInvite({ connectionId, memberId: BRUNO_PAID.member.id });
      const second = yield* joinAsReintersectPeer({ token: fresh.token, paid: partner });

      const loaded = yield* loadConnectionForAdmin(connectionId).pipe(
        Effect.provideService(CurrentPaid, partner),
      );

      expect(loaded.ownPeer).toMatchObject({
        id: second.peerId,
        teamId: second.teamId,
        role: "peer",
        status: "active",
      });
    }).pipe(Effect.provideService(CurrentPaid, BRUNO_PAID), Effect.provide(TestLayer)),
  );

  it.effect("hides connections from other workspaces", () =>
    Effect.gen(function* () {
      const { connectionId } = yield* seedConnection;
      const outsider = yield* sandboxBrunoPaid;

      const exit = yield* Effect.exit(
        loadConnectionForAdmin(connectionId).pipe(Effect.provideService(CurrentPaid, outsider)),
      );

      expect(exit).toStrictEqual(Exit.fail(new ConnectConnectionNotFoundError()));
    }).pipe(Effect.provideService(CurrentPaid, BRUNO_PAID), Effect.provide(TestLayer)),
  );

  it.effect("fails closed while the flag is off", () =>
    Effect.gen(function* () {
      const { connectionId } = yield* seedConnection;
      flagState.enabled = false;

      const exit = yield* Effect.exit(loadConnectionForAdmin(connectionId));

      expect(exit).toStrictEqual(Exit.fail(new ConnectDisabledError()));
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          flagState.enabled = true;
        }),
      ),
      Effect.provideService(CurrentPaid, BRUNO_PAID),
      Effect.provide(TestLayer),
    ),
  );

  it.effect("refuses a circle that already has a connection", () =>
    Effect.gen(function* () {
      const { teamId } = yield* seedConnection;

      const exit = yield* Effect.exit(assertCircleNotConnected(teamId));

      expect(exit).toStrictEqual(Exit.fail(new ConnectAlreadyConnectedError()));
    }).pipe(Effect.provide(TestLayer)),
  );
});
