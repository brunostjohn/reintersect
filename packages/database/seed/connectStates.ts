import type { Prisma, PrismaClient } from "@reintersect/database/generatedClient";
import type { ConnectStateLink, ConnectStateSummary, SeedInvite } from "./types";
import { createHmac } from "node:crypto";
import { Array, Option } from "effect";
import { seedConversationSurfaces } from "./circleChat";
import { seedGlobex, seedNorthwind, seedStarkIndustries } from "./connectStatesAwaiting";
import { seedVandelayImports } from "./connectStatesImport";
import { SEED_PREFIX } from "./connectStatesKit";
import {
  seedAcmePartners,
  seedHooli,
  seedInitech,
  seedPiedPiper,
  seedUmbrella,
} from "./connectStatesPeers";
import { seedRocicorp } from "./connectStatesRocicorp";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, FABIA_USER_ID, SANDBOX_ORG_ID } from "./ids";

const SEED_TRANSACTION_TIMEOUT_MS = 120_000;

const SEED_TRANSACTION_MAX_WAIT_MS = 10_000;

const OWNED = { startsWith: SEED_PREFIX };

const sandboxMemberId = async (db: PrismaClient, userId: string) => {
  const member = await db.member.findFirst({
    where: { organizationId: SANDBOX_ORG_ID, userId },
    select: { id: true },
  });

  return Option.getOrThrowWith(
    Option.map(Option.fromNullable(member), ({ id }) => id),
    () => new Error(`The Sandbox workspace has no member for user ${userId}; run db:seed first`),
  );
};

const assertBaseSeed = async (db: PrismaClient) => {
  const bruno = await db.member.findUnique({
    where: { id: BRUNO_MEMBER_ID },
    select: { id: true },
  });

  if (bruno === null) throw new Error("The base seed is missing; run db:seed first");
};

const resetConnectStates = async (tx: Prisma.TransactionClient) => {
  await tx.connectDelivery.deleteMany({ where: { connectionId: OWNED } });
  await tx.connectObject.deleteMany({ where: { connectionId: OWNED } });
  await tx.chatImport.deleteMany({ where: { id: OWNED } });
  await tx.team.deleteMany({ where: { id: OWNED } });
  await tx.actor.deleteMany({
    where: { OR: [{ id: OWNED }, { sourcePeer: { is: { connectionId: OWNED } } }] },
  });
  await tx.teamConnectionPeer.deleteMany({ where: { connectionId: OWNED } });
  await tx.teamConnection.deleteMany({ where: { id: OWNED } });
  await tx.connectChatInstallation.deleteMany({ where: { id: OWNED } });
};

const chatConnectionIds = async (tx: Prisma.TransactionClient) => {
  const peers = await tx.teamConnectionPeer.findMany({
    where: { connectionId: OWNED, kind: { in: ["slack", "discord"] } },
    select: { connectionId: true },
  });

  return Array.dedupe(Array.map(peers, ({ connectionId }) => connectionId));
};

export const seedConnectStates = async (db: PrismaClient) => {
  await assertBaseSeed(db);

  const sandboxBrunoMemberId = await sandboxMemberId(db, BRUNO_USER_ID);
  const sandboxFabiaMemberId = await sandboxMemberId(db, FABIA_USER_ID);
  const now = new Date();

  const described = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('reintersect.connect_capture', 'off', true)`;
      await resetConnectStates(tx);

      const context = { tx, now, sandboxBrunoMemberId, sandboxFabiaMemberId };

      const summaries = [
        await seedRocicorp(context),
        await seedAcmePartners(context),
        await seedStarkIndustries(context),
        await seedNorthwind(context),
        await seedGlobex(context),
        await seedUmbrella(context),
        await seedInitech(context),
        await seedHooli(context),
        await seedPiedPiper(context),
        await seedVandelayImports(context),
      ];
      const withChat = await chatConnectionIds(tx);

      return Array.map(summaries, (summary) => ({
        ...summary,
        hasViewer: Option.exists(Option.fromNullable(summary.connection), ({ connectionId }) =>
          Array.contains(withChat, connectionId),
        ),
      }));
    },
    { timeout: SEED_TRANSACTION_TIMEOUT_MS, maxWait: SEED_TRANSACTION_MAX_WAIT_MS },
  );
  const seededTeams = await db.team.findMany({ where: { id: OWNED }, select: { id: true } });

  await seedConversationSurfaces(
    db,
    Array.map(seededTeams, ({ id }) => id),
  );

  return described;
};

const inviteState = ({ consumedAt, expiresAt }: SeedInvite, now: Date) => {
  if (consumedAt !== undefined) return "consumed";

  return expiresAt.getTime() <= now.getTime() ? "expired" : "open";
};

const viewerKey = ({ connectionId, linkNonce }: ConnectStateLink) =>
  createHmac("sha256", linkNonce).update(connectionId).digest("base64url");

interface DescribedConnectState extends ConnectStateSummary {
  readonly hasViewer: boolean;
}

export const describeConnectStates = (
  summaries: ReadonlyArray<DescribedConnectState>,
  shareOrigin: string,
) => {
  const now = new Date();

  return Array.flatMap(summaries, (summary, index) => [
    `${index + 1}. ${summary.name}: ${summary.title}`,
    `   circle        /circles/${summary.slug}`,
    `   connections   /settings/circle/${summary.slug}/connections`,
    ...Option.match(Option.fromNullable(summary.sandboxSlug), {
      onNone: () => [],
      onSome: (slug) => [
        `   sandbox copy  /circles/${slug} (switch to the Sandbox workspace)`,
        `   sandbox conn  /settings/circle/${slug}/connections`,
      ],
    }),
    ...Option.match(Option.fromNullable(summary.connection), {
      onNone: () => [],
      onSome: (connection) => [
        ...(summary.hasViewer
          ? [
              `   viewer        ${shareOrigin}/connect/${connection.connectionId}/${viewerKey(connection)}`,
            ]
          : []),
        ...Array.map(
          connection.invites,
          (invite) =>
            `   invite        ${shareOrigin}/connect/join/${invite.token} (${inviteState(invite, now)})`,
        ),
      ],
    }),
    "",
  ]);
};
