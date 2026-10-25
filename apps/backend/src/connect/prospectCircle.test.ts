import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { ConfigProvider, Duration, Effect, Option, TestClock } from "effect";
import { createServerTestLayer, validParagraphContent } from "#__test__/index";
import { connectHomeWorkspace } from "./home";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  seedHostCircle,
  seedHostConnection,
  seedInternalCircle,
} from "./testFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const NOW = Date.parse("2026-10-25T12:00:00.000Z");

const SANDBOX_OWNER = { organizationId: SANDBOX_ORG_ID, ownerUserId: BRUNO_USER_ID };

const withHomeConfig = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.configProviderWith((current) =>
    Effect.withConfigProvider(
      effect,
      ConfigProvider.fromMap(
        new Map([
          ["REINTERSECT_HOME_ORGANIZATION_ID", REINTERSECT_ORG_ID],
          ["REINTERSECT_HOME_MEMBER_ID", FABIA_MEMBER_ID],
        ]),
      ).pipe(ConfigProvider.orElse(() => current)),
    ),
  );

const ownerSignsUpAs = (email: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.user.update({ where: { id: BRUNO_USER_ID }, data: { email } }),
  );

interface LinkOptions {
  readonly teamId: string;
  readonly email?: string;
  readonly domain?: string;
  readonly backfill?: "none" | "days30" | "all";
}

const link = ({ teamId, email, domain, backfill }: LinkOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.prospectCircle.create({
      data: { teamId, email, domain, backfill, createdBy: "fabia@example.com" },
    }),
  );

const blockPeerJoins = Effect.flatMap(PrismaService, (db) =>
  db
    .$executeRawUnsafe(
      `CREATE FUNCTION block_peer_join() RETURNS trigger AS $$ BEGIN IF NEW.role = 'peer' THEN RAISE EXCEPTION 'join blocked'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`,
    )
    .pipe(
      Effect.zipRight(
        db.$executeRawUnsafe(
          `CREATE TRIGGER block_peer_join BEFORE INSERT ON "TeamConnectionPeer" FOR EACH ROW EXECUTE FUNCTION block_peer_join()`,
        ),
      ),
    ),
);

const allowPeerJoins = Effect.flatMap(PrismaService, (db) =>
  db.$executeRawUnsafe(`DROP TRIGGER block_peer_join ON "TeamConnectionPeer"`),
);

const failedHome = connectHomeWorkspace(SANDBOX_OWNER).pipe(withHomeConfig, Effect.flip);

const connectedHome = connectHomeWorkspace(SANDBOX_OWNER).pipe(
  withHomeConfig,
  Effect.flatMap(
    Option.match({
      onNone: () => Effect.dieMessage("expected a home connection"),
      onSome: Effect.succeed,
    }),
  ),
);

const companyDomain = () => `acme-${createId().slice(0, 8)}.dev`;

describe("prospect circles in the home connection", () => {
  it.effect("connects through the circle linked to the owner's email and shares its history", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);

      const email = `bruno@${companyDomain()}`;
      const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const post = yield* db.teamMessageBoardPost.create({
        data: {
          teamId,
          authorId: FABIA_MEMBER_ID,
          createdAt: new Date(NOW - Duration.toMillis(Duration.days(2))),
          title: validParagraphContent,
          content: validParagraphContent,
        },
      });

      yield* link({ teamId, email });
      yield* ownerSignsUpAs(email);

      const home = yield* connectedHome;
      const peer = yield* db.teamConnectionPeer.findUniqueOrThrow({
        where: { teamId: home.teamId },
        include: { team: true },
      });
      const deliveries = yield* db.connectDelivery.findMany({ where: { targetPeerId: peer.id } });

      expect(home.homeTeamId).toBe(teamId);
      expect(yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { teamId } })).toMatchObject({
        role: "host",
        backfill: "days30",
        connectionId: home.connectionId,
      });
      expect(peer.team).toMatchObject({ name: "Reintersect", emoji: "💜", orgId: SANDBOX_ORG_ID });
      expect(deliveries.map(({ objectKind, sourceRowId }) => [objectKind, sourceRowId])).toEqual([
        ["post", post.id],
      ]);
      expect(yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID, name: "Sandbox" } })).toBe(
        0,
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("prefers the owner's exact email over their company domain", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const domain = companyDomain();
      const byDomain = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const byEmail = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* link({ teamId: byDomain, domain });
      yield* link({ teamId: byEmail, email: `bruno@${domain}` });
      yield* ownerSignsUpAs(`bruno@${domain}`);

      expect((yield* connectedHome).homeTeamId).toBe(byEmail);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("matches a colleague's company domain", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const domain = companyDomain();
      const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* link({ teamId, domain });
      yield* ownerSignsUpAs(`bruno@${domain}`);

      expect((yield* connectedHome).homeTeamId).toBe(teamId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("ignores connected and internal circles and makes a fresh circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);

      const domain = companyDomain();
      const connected = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const internal = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* seedHostConnection(connected);
      yield* link({ teamId: connected, domain });
      yield* link({ teamId: internal, email: `bruno@${domain}` });
      yield* ownerSignsUpAs(`bruno@${domain}`);

      const home = yield* connectedHome;

      expect([connected, internal]).not.toContain(home.homeTeamId);
      expect(yield* db.team.findUniqueOrThrow({ where: { id: home.homeTeamId } })).toMatchObject({
        orgId: REINTERSECT_ORG_ID,
        name: "Sandbox",
        emoji: "🤝",
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never matches on a public email domain", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* link({ teamId, domain: "gmail.com" });
      yield* ownerSignsUpAs(`bruno.${createId().slice(0, 8)}@gmail.com`);

      expect((yield* connectedHome).homeTeamId).not.toBe(teamId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("frees a prospect circle whose join failed, so the next signup still lands in it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);

      const email = `bruno@${companyDomain()}`;
      const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* link({ teamId, email });
      yield* ownerSignsUpAs(email);
      yield* blockPeerJoins;
      yield* failedHome;

      expect(yield* db.team.count({ where: { id: teamId } })).toBe(1);
      expect(yield* db.teamConnectionPeer.count({ where: { teamId } })).toBe(0);
      expect(
        yield* db.teamConnectionPeer.findFirstOrThrow({
          where: {
            role: "host",
            organizationId: REINTERSECT_ORG_ID,
            statusReason: "home_join_failed",
          },
        }),
      ).toMatchObject({ teamId: null, status: "disconnected" });

      yield* allowPeerJoins;

      expect((yield* connectedHome).homeTeamId).toBe(teamId);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("removes a fresh 🤝 circle whose join failed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);
      yield* blockPeerJoins;
      yield* failedHome;

      expect(yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID, name: "Sandbox" } })).toBe(
        0,
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("honours the link's backfill and a padded, mixed-case owner email", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* TestClock.setTime(NOW);

      const domain = companyDomain();
      const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* db.teamMessageBoardPost.create({
        data: {
          teamId,
          authorId: FABIA_MEMBER_ID,
          createdAt: new Date(NOW - Duration.toMillis(Duration.days(2))),
          title: validParagraphContent,
          content: validParagraphContent,
        },
      });
      yield* link({ teamId, email: `bruno@${domain}`, backfill: "none" });
      yield* ownerSignsUpAs(` Bruno@${domain.toUpperCase()} `);

      const home = yield* connectedHome;

      expect(home.homeTeamId).toBe(teamId);
      expect(yield* db.connectDelivery.count({ where: { connectionId: home.connectionId } })).toBe(
        0,
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("ignores a linked circle in another workspace", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      const domain = companyDomain();
      const elsewhere = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER, SANDBOX_ORG_ID);

      yield* link({ teamId: elsewhere, domain });
      yield* ownerSignsUpAs(`bruno@${domain}`);

      expect((yield* connectedHome).homeTeamId).not.toBe(elsewhere);
    }).pipe(Effect.provide(TestLayer)),
  );
});
