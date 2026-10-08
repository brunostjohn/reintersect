import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { ConfigProvider, Effect, Option, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { createInvite } from "#connect/invite";
import { CONNECT_INVITE_COOKIE, claimConnectInvite } from "#connect/inviteClaim";
import { createHostConnection } from "#connect/peers";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  seedHostCircle,
  seedReintersectPeer,
  seedSlackPeer,
} from "#connect/testFixtures";
import { workspaceAccess } from "./access";

const TestLayer = createServerTestLayer({ seed: true });

const NOW = Date.parse("2026-10-07T12:00:00.000Z");

const USER_ID = "user-1";

const withWaitlistDisabled = (disabled: boolean) =>
  Effect.withConfigProvider(
    ConfigProvider.fromMap(new Map([["DISABLE_WAITLIST", `${disabled}`]])).pipe(
      ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
    ),
  );

const accessFor = (email: string, cookieHeader?: string) =>
  workspaceAccess({ userId: USER_ID, email, cookieHeader }).pipe(withWaitlistDisabled(false));

const cookieFor = (nonce: string) => `other=1; ${CONNECT_INVITE_COOKIE}=${nonce}`;

const seedWaitlistRow = (email: string, accepted: boolean) =>
  Effect.flatMap(PrismaService, (db) => db.waitlist.create({ data: { email, accepted } }));

const approveDomain = (domain: string) =>
  Effect.flatMap(PrismaService, (db) => db.approvedEmailDomain.create({ data: { domain } }));

const seedConnection = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  yield* TestClock.setTime(NOW);

  const { connection, invite } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "none",
  });

  return { connectionId: connection.id, token: invite.token };
});

const seedConversionInvite = Effect.gen(function* () {
  const { connectionId } = yield* seedConnection;

  const sourcePeerId = yield* seedSlackPeer({ connectionId });
  const { token } = yield* createInvite({
    connectionId,
    memberId: BRUNO_MEMBER_ID,
    conversionSourcePeerId: sourcePeerId,
  });

  return { connectionId, sourcePeerId, token };
});

const convertWorkspaceFrom = (connectionId: string, sourcePeerId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const peerId = yield* seedReintersectPeer(connectionId);

    yield* db.teamConnectionPeer.update({
      where: { id: peerId },
      data: { convertedFromPeerId: sourcePeerId },
    });
  });

describe("workspaceAccess", () => {
  it.effect("lets everyone in while the waitlist is disabled", () =>
    Effect.gen(function* () {
      const access = yield* workspaceAccess({
        userId: USER_ID,
        email: "someone@gmail.com",
        cookieHeader: undefined,
      }).pipe(withWaitlistDisabled(true));

      expect(access).toStrictEqual(Option.some("waitlist_disabled"));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("approves an accepted waitlist email whatever its case", () =>
    Effect.gen(function* () {
      yield* seedWaitlistRow("ana@acme.com", true);

      expect(yield* accessFor("Ana@ACME.com")).toStrictEqual(Option.some("approved_email"));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps someone still waiting on the waitlist out", () =>
    Effect.gen(function* () {
      yield* seedWaitlistRow("ana@gmail.com", false);

      expect(yield* accessFor("ana@gmail.com")).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("approves an address on a pre-approved company domain", () =>
    Effect.gen(function* () {
      yield* approveDomain("acme.com");

      expect(yield* accessFor("bo@acme.com")).toStrictEqual(Option.some("approved_domain"));
      expect(yield* accessFor("bo@eng.acme.com")).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never approves a public email domain", () =>
    Effect.gen(function* () {
      yield* approveDomain("gmail.com");

      expect(yield* accessFor("bo@gmail.com")).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("checks the flag, then the email, then the domain, then Connect", () =>
    Effect.gen(function* () {
      const { token } = yield* seedConnection;

      const cookie = cookieFor(yield* claimConnectInvite(token));

      yield* seedWaitlistRow("ana@acme.com", true);
      yield* approveDomain("acme.com");

      expect(
        yield* workspaceAccess({
          userId: USER_ID,
          email: "ana@acme.com",
          cookieHeader: cookie,
        }).pipe(withWaitlistDisabled(true)),
      ).toStrictEqual(Option.some("waitlist_disabled"));
      expect(yield* accessFor("ana@acme.com", cookie)).toStrictEqual(Option.some("approved_email"));
      expect(yield* accessFor("bo@acme.com", cookie)).toStrictEqual(Option.some("approved_domain"));
      expect(yield* accessFor("bo@gmail.com", cookie)).toStrictEqual(Option.some("connect"));
      expect(yield* accessFor("bo@gmail.com")).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("ignores an unknown Connect claim", () =>
    Effect.gen(function* () {
      expect(yield* accessFor("bo@gmail.com", cookieFor("unknown-nonce"))).toStrictEqual(
        Option.none(),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("allows one workspace per Connect conversion source peer", () =>
    Effect.gen(function* () {
      const { connectionId, sourcePeerId, token } = yield* seedConversionInvite;

      const cookie = cookieFor(yield* claimConnectInvite(token));

      expect(yield* accessFor("bo@gmail.com", cookie)).toStrictEqual(Option.some("connect"));

      yield* convertWorkspaceFrom(connectionId, sourcePeerId);

      const { token: retry } = yield* createInvite({
        connectionId,
        memberId: BRUNO_MEMBER_ID,
        conversionSourcePeerId: sourcePeerId,
      });
      const retryCookie = cookieFor(yield* claimConnectInvite(retry));

      expect(yield* accessFor("bo@gmail.com", cookie)).toStrictEqual(Option.none());
      expect(yield* accessFor("bo@gmail.com", retryCookie)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );
});
