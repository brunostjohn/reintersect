import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Exit, Option } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { confirmSlackImportPartners } from "./partners";

const adminPaid = new Paid({
  paid: true,
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  member: {
    id: BRUNO_MEMBER_ID,
    role: "owner",
    userId: BRUNO_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  session: { userId: BRUNO_USER_ID, activeOrganizationId: REINTERSECT_ORG_ID },
  user: { id: BRUNO_USER_ID, email: "bruno@example.com" },
});

interface SeedChannel {
  readonly name: string;
  readonly shared: boolean;
  readonly reconnect: boolean;
}

interface SeedGroup {
  readonly teamId: Option.Option<string>;
  readonly channels: ReadonlyArray<SeedChannel>;
}

const seedImport = Effect.fn("test.seedPartnersImport")(function* (
  groups: ReadonlyArray<SeedGroup>,
) {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "oauth",
      wizardStep: "partners",
      circlesConfirmedAt: new Date(0),
      circlesStatus: "running",
    },
  });

  yield* Effect.forEach(groups, ({ teamId, channels }, position) =>
    db.chatImportGroup.create({
      data: {
        importId: chatImport.id,
        name: `Group ${position}`,
        emoji: "🤝",
        position,
        confirmed: true,
        createSlug: `group-${position}`,
        teamId: Option.getOrNull(teamId),
        channels: {
          create: Array.map(channels, ({ name, shared, reconnect }) => ({
            importId: chatImport.id,
            sourceChannelId: `C_${name}`,
            name,
            decision: channels.length > 1 ? ("merge" as const) : ("keep" as const),
            sharedWithTeamIds: shared ? ["TPARTNER"] : [],
            reconnectAfterImport: reconnect,
          })),
        },
      },
    }),
  );

  const seeded = yield* db.chatImportChannel.findMany({
    where: { importId: chatImport.id },
    select: { id: true, name: true },
  });

  return {
    importId: chatImport.id,
    channelId: (name: string) =>
      Option.getOrThrow(Array.findFirst(seeded, (channel) => channel.name === name)).id,
  };
});

const reconnectFlags = (importId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImportChannel.findMany({
      where: { importId },
      orderBy: { name: "asc" },
      select: { name: true, reconnectAfterImport: true },
    }),
  );

const wizardStep = (importId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImport
      .findUniqueOrThrow({ where: { id: importId }, select: { wizardStep: true } })
      .pipe(Effect.map(({ wizardStep: step }) => step)),
  );

const partnersConfirmed = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
  getCapturedEvents.pipe(
    Effect.map((events) =>
      Array.filter(events, ({ event }) => event === "import_partners_confirmed"),
    ),
  ),
);

describe("confirmSlackImportPartners", () => {
  it.effect("connects the chosen partner channels, turns the others off and moves to people", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const chosenTeam = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const declinedTeam = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const mergedTeam = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const { importId, channelId } = yield* seedImport([
        {
          teamId: Option.some(chosenTeam),
          channels: [{ name: "ext-launch", shared: true, reconnect: true }],
        },
        {
          teamId: Option.some(declinedTeam),
          channels: [{ name: "ext-support", shared: true, reconnect: true }],
        },
        {
          teamId: Option.some(mergedTeam),
          channels: [
            { name: "ext-agency", shared: true, reconnect: false },
            { name: "design", shared: false, reconnect: false },
          ],
        },
      ]);

      const result = yield* confirmSlackImportPartners({
        importId,
        connectChannelIds: [channelId("ext-launch"), channelId("ext-agency"), "unknown"],
      });

      expect(result).toStrictEqual({ connected: 1 });
      expect(yield* reconnectFlags(importId)).toStrictEqual([
        { name: "design", reconnectAfterImport: false },
        { name: "ext-agency", reconnectAfterImport: false },
        { name: "ext-launch", reconnectAfterImport: true },
        { name: "ext-support", reconnectAfterImport: false },
      ]);
      expect(
        yield* db.teamConnectionPeer.findMany({
          where: { teamId: { in: [chosenTeam, declinedTeam, mergedTeam] } },
          select: { teamId: true, role: true, backfill: true },
        }),
      ).toStrictEqual([{ teamId: chosenTeam, role: "host", backfill: "all" }]);
      expect(yield* wizardStep(importId)).toBe("people");

      const confirmed = yield* partnersConfirmed;

      expect(confirmed).toHaveLength(1);
      expect(confirmed[0]?.properties).toMatchObject({
        import_id: importId,
        provider: "slack",
        offered: 2,
        connected: 1,
      });

      const replay = yield* confirmSlackImportPartners({ importId, connectChannelIds: [] });

      expect(replay).toStrictEqual({ connected: 1 });
      expect(yield* reconnectFlags(importId)).toContainEqual({
        name: "ext-launch",
        reconnectAfterImport: true,
      });
      expect(yield* partnersConfirmed).toHaveLength(1);
    }).pipe(
      Effect.provideService(CurrentPaid, adminPaid),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect("waits for the chosen circles to exist before connecting them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { importId, channelId } = yield* seedImport([
        {
          teamId: Option.none(),
          channels: [{ name: "ext-launch", shared: true, reconnect: true }],
        },
      ]);
      const payload = { importId, connectChannelIds: [channelId("ext-launch")] };

      const early = yield* Effect.exit(confirmSlackImportPartners(payload));

      expect(early).toStrictEqual(
        Exit.fail(new ChatImportStateError({ expected: "circlesCreated" })),
      );
      expect(yield* wizardStep(importId)).toBe("partners");

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);

      yield* db.chatImportGroup.updateMany({ where: { importId }, data: { teamId } });

      expect(yield* confirmSlackImportPartners(payload)).toStrictEqual({ connected: 1 });
      expect(yield* db.teamConnectionPeer.count({ where: { teamId, role: "host" } })).toBe(1);
      expect(yield* wizardStep(importId)).toBe("people");
    }).pipe(
      Effect.provideService(CurrentPaid, adminPaid),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect("moves on without waiting when every partner is turned off", () =>
    Effect.gen(function* () {
      const { importId } = yield* seedImport([
        {
          teamId: Option.none(),
          channels: [{ name: "ext-launch", shared: true, reconnect: true }],
        },
      ]);

      expect(yield* confirmSlackImportPartners({ importId, connectChannelIds: [] })).toStrictEqual({
        connected: 0,
      });
      expect(yield* reconnectFlags(importId)).toStrictEqual([
        { name: "ext-launch", reconnectAfterImport: false },
      ]);
      expect(yield* wizardStep(importId)).toBe("people");
    }).pipe(
      Effect.provideService(CurrentPaid, adminPaid),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect("refuses an import whose circles are not confirmed yet", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { importId } = yield* seedImport([]);

      yield* db.chatImport.update({
        where: { id: importId },
        data: { circlesConfirmedAt: null, wizardStep: "circles" },
      });

      expect(
        yield* Effect.exit(confirmSlackImportPartners({ importId, connectChannelIds: [] })),
      ).toStrictEqual(Exit.fail(new ChatImportStateError({ expected: "partners" })));
    }).pipe(
      Effect.provideService(CurrentPaid, adminPaid),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});
