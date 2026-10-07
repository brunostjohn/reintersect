import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import {
  ConnectCircleNotExternalError,
  ConnectPeerNotFoundError,
} from "@reintersect/effect/errors";
import {
  DiscordEmulator,
  DiscordEmulatorTestLayer,
} from "@reintersect/effect/test/discordEmulator";
import { Effect, Exit, Layer, Option } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { connectDiscordChannel, seedDiscordGuild } from "#connect/discord/testFixtures";
import { UnauthorizedError } from "#errors/index";
import { CurrentPaid } from "#middleware/paid/definition";
import { ConnectRPCLive } from "./handlers";
import { readOnlyUrl } from "./link";
import { createHostConnection } from "./peers";
import { ConnectRPC } from "./rpc";
import { EncryptionTestLayer, makeSlackFake } from "./slackTestFixtures";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  FABIA_PAID,
  sandboxBrunoPaid,
  seedHostCircle,
  seedInternalCircle,
  seedSlackPeer,
} from "./testFixtures";

const flagState = vi.hoisted(() => ({ enabled: true }));

vi.mock("./flag", () => ({
  connectEnabled: () => Effect.succeed(flagState.enabled),
  discordConnectEnabled: () => Effect.succeed(flagState.enabled),
}));

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  EncryptionTestLayer,
  makeSlackFake().layer,
  DiscordEmulatorTestLayer,
);

const createConnectionHandler = ConnectRPC.accessHandler("CreateConnection").pipe(
  Effect.provide(ConnectRPCLive),
);

const acceptInviteHandler = ConnectRPC.accessHandler("AcceptConnectInvite").pipe(
  Effect.provide(ConnectRPCLive),
);

const getReadOnlyLinkHandler = ConnectRPC.accessHandler("GetReadOnlyLink").pipe(
  Effect.provide(ConnectRPCLive),
);

const rotateLinkHandler = ConnectRPC.accessHandler("RotateLink").pipe(
  Effect.provide(ConnectRPCLive),
);

const seedInvite = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  const { connection, invite } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "none",
  });

  return { connectionId: connection.id, token: invite.token };
});

const partnerPeers = (connectionId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamConnectionPeer.count({ where: { connectionId, organizationId: SANDBOX_ORG_ID } }),
  );

describe("ConnectRPC CreateConnection", () => {
  it.effect("connects an external circle and refuses one that is not external", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const createConnection = yield* createConnectionHandler.pipe(
        Effect.provideService(CurrentPaid, BRUNO_PAID),
      );

      const internalId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const externalId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

      const refused = yield* Effect.exit(
        createConnection({ teamId: internalId, backfill: "days30" }, Headers.empty),
      );
      const created = yield* createConnection(
        { teamId: externalId, backfill: "days30" },
        Headers.empty,
      );

      expect(refused).toStrictEqual(Exit.fail(new ConnectCircleNotExternalError()));
      expect(created).not.toHaveProperty("readOnlyUrl");
      expect(yield* db.teamConnectionPeer.count({ where: { teamId: internalId } })).toBe(0);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({
          where: { teamId: externalId },
          select: { connectionId: true, role: true },
        }),
      ).toStrictEqual({ connectionId: created.connectionId, role: "host" });
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("ConnectRPC AcceptConnectInvite", () => {
  it.effect("lets a partner workspace outside the rollout join with the host's invite", () =>
    Effect.gen(function* () {
      const { connectionId, token } = yield* seedInvite;
      const partner = yield* sandboxBrunoPaid;
      const acceptInvite = yield* acceptInviteHandler.pipe(
        Effect.provideService(CurrentPaid, partner),
      );

      flagState.enabled = false;

      const joined = yield* acceptInvite({ token, circleName: "Outside rollout" }, Headers.empty);

      expect(joined.slug).toBe("outside-rollout");
      expect(yield* partnerPeers(connectionId)).toBe(1);
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          flagState.enabled = true;
        }),
      ),
      Effect.provide(TestLayer),
    ),
  );

  it.effect("lets a workspace member who is not an admin join while the flag is on", () =>
    Effect.gen(function* () {
      const { connectionId, token } = yield* seedInvite;
      const partner = yield* sandboxBrunoPaid;
      const acceptInvite = yield* acceptInviteHandler.pipe(
        Effect.provideService(CurrentPaid, partner),
      );

      const joined = yield* acceptInvite({ token, circleName: "Partners" }, Headers.empty);

      expect(partner.member.role).toBe("member");
      expect(joined.slug).toBe("partners");
      expect(yield* partnerPeers(connectionId)).toBe(1);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("ConnectRPC GetReadOnlyLink", () => {
  it.effect("returns the current link to host admins only once a Slack peer exists", () =>
    Effect.gen(function* () {
      const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const { connection } = yield* createHostConnection({
        paid: BRUNO_PAID,
        teamId,
        backfill: "none",
      });
      const asAdmin = yield* getReadOnlyLinkHandler.pipe(
        Effect.provideService(CurrentPaid, BRUNO_PAID),
      );
      const asMember = yield* getReadOnlyLinkHandler.pipe(
        Effect.provideService(CurrentPaid, FABIA_PAID),
      );

      const withoutSlack = yield* Effect.exit(
        asAdmin({ connectionId: connection.id }, Headers.empty),
      );

      yield* seedSlackPeer({ connectionId: connection.id, status: "disconnected" });

      const link = yield* asAdmin({ connectionId: connection.id }, Headers.empty);
      const refused = yield* Effect.exit(asMember({ connectionId: connection.id }, Headers.empty));

      expect(withoutSlack).toStrictEqual(Exit.fail(new ConnectPeerNotFoundError()));
      expect(link).toStrictEqual({ readOnlyUrl: readOnlyUrl(connection) });
      expect(refused).toStrictEqual(
        Exit.fail(
          new UnauthorizedError({
            message: "Only circle admins and owners can manage its connections",
          }),
        ),
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("ConnectRPC RotateLink", () => {
  it.effect("puts the rotated link on the connected Discord channel's notice", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const { connectionId, token } = yield* seedInvite;
      const peer = yield* connectDiscordChannel({
        connectionId,
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
        channelId: channels.launch.id,
      });
      const rotate = yield* rotateLinkHandler.pipe(Effect.provideService(CurrentPaid, BRUNO_PAID));

      const rotated = yield* rotate({ connectionId }, Headers.empty);

      const notice = yield* emulator.message(channels.launch.id, peer.chatNoticeMessageId ?? "");

      expect(Option.getOrNull(notice)?.components).toMatchObject([
        { components: [{ url: rotated.readOnlyUrl }] },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
