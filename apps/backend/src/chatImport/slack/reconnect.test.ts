import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { ConnectPeerNotFoundError } from "@reintersect/effect/errors";
import { DiscordEmulatorTestLayer } from "@reintersect/effect/test/discordEmulator";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Exit, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { ConnectRPCLive } from "#connect/handlers";
import { readInvite } from "#connect/invite";
import { createHostConnection } from "#connect/peers";
import { ConnectRPC } from "#connect/rpc";
import { EncryptionTestLayer, makeSlackFake } from "#connect/slackTestFixtures";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  FABIA_PAID,
  seedHostCircle,
  seedInternalCircle,
} from "#connect/testFixtures";
import { UnauthorizedError } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { FailingStorySchedulerLive, storyJobs } from "#mutations/server/stories/testFixtures";
import { reconnectImportedCircles } from "./reconnect";

interface SeedChannel {
  readonly name: string;
  readonly reconnect: boolean;
}

interface SeedGroup {
  readonly teamId: string;
  readonly channels: ReadonlyArray<SeedChannel>;
}

const RpcTestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  EncryptionTestLayer,
  makeSlackFake().layer,
  DiscordEmulatorTestLayer,
);

const regatePayloads = Effect.map(storyJobs("regate-story-sources"), (jobs) =>
  Array.map(jobs, ({ payload }) => payload),
);

const regateOf = (teamId: string) =>
  expect.objectContaining({
    organizationId: REINTERSECT_ORG_ID,
    scope: { _tag: "circle", teamId },
  });

const createInviteHandler = ConnectRPC.accessHandler("CreateInvite").pipe(
  Effect.provide(ConnectRPCLive),
);

const readOnlyLinkHandler = ConnectRPC.accessHandler("GetReadOnlyLink").pipe(
  Effect.provide(ConnectRPCLive),
);

const UNAUTHORIZED = Exit.fail(
  new UnauthorizedError({ message: "Only circle admins and owners can manage its connections" }),
);

const seedImport = (groups: ReadonlyArray<SeedGroup>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const chatImport = yield* db.chatImport.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        activeOrganizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        source: "export",
        wizardStep: "extras",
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
          teamId,
          channels: {
            create: Array.map(channels, ({ name, reconnect }) => ({
              importId: chatImport.id,
              sourceChannelId: `C_${name}`,
              name,
              sharedWithTeamIds: reconnect ? ["TPARTNER"] : [],
              reconnectAfterImport: reconnect,
            })),
          },
        },
      }),
    );

    return chatImport.id;
  });

describe("reconnectImportedCircles", () => {
  it.effect(
    "makes each imported circle with a channel to reconnect external and opens its pending connection",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const partners = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
        const internal = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
        const importId = yield* seedImport([
          {
            teamId: partners,
            channels: [
              { name: "ext-launch", reconnect: true },
              { name: "ext-support", reconnect: true },
              { name: "launch-internal", reconnect: false },
            ],
          },
          { teamId: internal, channels: [{ name: "random", reconnect: false }] },
        ]);

        expect(yield* reconnectImportedCircles({ paid: BRUNO_PAID, importId })).toBe(1);
        expect(yield* reconnectImportedCircles({ paid: BRUNO_PAID, importId })).toBe(0);

        const peers = yield* db.teamConnectionPeer.findMany({
          where: { teamId: { in: [partners, internal] } },
          select: {
            teamId: true,
            role: true,
            backfill: true,
            connection: { select: { status: true, _count: { select: { peers: true } } } },
          },
        });
        const circles = yield* db.team.findMany({
          where: { id: { in: [partners, internal] } },
          select: { id: true, external: true },
          orderBy: { external: "desc" },
        });
        const channels = yield* db.chatImportChannel.findMany({ where: { importId } });
        const created = (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "circle_connection_created",
        );

        expect(peers).toStrictEqual([
          {
            teamId: partners,
            role: "host",
            backfill: "all",
            connection: { status: "pending", _count: { peers: 1 } },
          },
        ]);
        expect(circles).toStrictEqual([
          { id: partners, external: true },
          { id: internal, external: false },
        ]);
        expect(created).toHaveLength(1);
        expect(JSON.stringify(channels)).not.toContain("/connect/join/");
      }).pipe(Effect.provide(createServerTestLayer({ seed: true }))),
  );

  it.effect("leaves a circle that is already connected untouched", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const partners = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const existing = yield* createHostConnection({
        paid: BRUNO_PAID,
        teamId: partners,
        backfill: "days30",
      });
      const importId = yield* seedImport([
        { teamId: partners, channels: [{ name: "ext-launch", reconnect: true }] },
      ]);

      expect(yield* reconnectImportedCircles({ paid: BRUNO_PAID, importId })).toBe(0);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({
          where: { teamId: partners },
          select: { connectionId: true, backfill: true },
        }),
      ).toStrictEqual({ connectionId: existing.connection.id, backfill: "days30" });
    }).pipe(Effect.provide(createServerTestLayer({ seed: true }))),
  );

  it.effect(
    "lets a circle admin mint the invite of the pending connection, with no view link before Slack joins",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const partners = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
        const importId = yield* seedImport([
          { teamId: partners, channels: [{ name: "ext-launch", reconnect: true }] },
        ]);

        yield* reconnectImportedCircles({ paid: BRUNO_PAID, importId });

        const { connectionId } = yield* db.teamConnectionPeer.findUniqueOrThrow({
          where: { teamId: partners },
          select: { connectionId: true },
        });
        const inviteAsAdmin = yield* createInviteHandler.pipe(
          Effect.provideService(CurrentPaid, BRUNO_PAID),
        );
        const inviteAsMember = yield* createInviteHandler.pipe(
          Effect.provideService(CurrentPaid, FABIA_PAID),
        );
        const readOnlyLink = yield* readOnlyLinkHandler.pipe(
          Effect.provideService(CurrentPaid, BRUNO_PAID),
        );

        const invite = yield* inviteAsAdmin({ connectionId }, Headers.empty);
        const info = yield* readInvite(invite.token);
        const link = yield* Effect.exit(readOnlyLink({ connectionId }, Headers.empty));
        const refused = yield* Effect.exit(inviteAsMember({ connectionId }, Headers.empty));

        expect(invite.url).toContain(`/connect/join/${invite.token}`);
        expect(info).toMatchObject({ connectionId, circleName: "Launch partners" });
        expect(link).toStrictEqual(Exit.fail(new ConnectPeerNotFoundError()));
        expect(refused).toStrictEqual(UNAUTHORIZED);
      }).pipe(Effect.provide(RpcTestLayer)),
  );

  it.effect("asks regate to narrow story text from each circle it makes external", () =>
    Effect.gen(function* () {
      const partners = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const internal = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const importId = yield* seedImport([
        { teamId: partners, channels: [{ name: "ext-launch", reconnect: true }] },
        { teamId: internal, channels: [{ name: "random", reconnect: false }] },
      ]);

      yield* reconnectImportedCircles({ paid: BRUNO_PAID, importId });

      expect(yield* regatePayloads).toStrictEqual([regateOf(partners), regateOf(partners)]);
    }).pipe(Effect.provide(createServerTestLayer({ seed: true }))),
  );

  it.effect("still makes the circle external when the regate can't be scheduled", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const partners = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const importId = yield* seedImport([
        { teamId: partners, channels: [{ name: "ext-launch", reconnect: true }] },
      ]);

      expect(yield* reconnectImportedCircles({ paid: BRUNO_PAID, importId })).toBe(1);
      expect(
        yield* db.team.findUniqueOrThrow({ where: { id: partners }, select: { external: true } }),
      ).toStrictEqual({ external: true });
      expect(yield* regatePayloads).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          createServerTestLayer({ seed: true }),
          Layer.fresh(FailingStorySchedulerLive),
        ),
      ),
    ),
  );
});
