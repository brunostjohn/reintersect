import type { TeamKind } from "@reintersect/database/generatedClient";
import type { ConnectChatProvider } from "@reintersect/effect/schema";
import { randomBytes } from "node:crypto";
import {
  BRUNO_MEMBER_ID,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { deriveConnectKey } from "@reintersect/effect/utils";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Effect, Layer } from "effect";

export interface GateRosterMember {
  readonly externalUserId: string;
  readonly displayName: string;
}

export interface SeedGatedConnectionOptions {
  readonly provider: ConnectChatProvider;
  readonly roster: ReadonlyArray<GateRosterMember>;
  readonly kind?: TeamKind;
}

const CHANNEL_IDS: Record<ConnectChatProvider, string> = {
  slack: "CE2EGATELUMEN",
  discord: "1300000000000000101",
};

const mintNonce = () => randomBytes(32).toString("base64url");

const seedGatedConnectionEffect = Effect.fn("e2e.shared.seedGatedConnection")(function* ({
  provider,
  roster,
  kind = "posts",
}: SeedGatedConnectionOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const run = randomBytes(4).toString("hex");
  const connectionId = `e2e-gate-${provider}-${run}`;
  const teamId = `${connectionId}-circle`;
  const peerId = `${connectionId}-${provider}`;
  const hostPeerId = `${connectionId}-host`;
  const linkNonce = mintNonce();
  const circleName = `Lumen gate ${provider} ${run}`;
  const postTitle = `Gated rollout notes ${run}`;

  yield* db.team.create({
    data: {
      id: teamId,
      orgId: REINTERSECT_ORG_ID,
      name: circleName,
      slug: connectionId,
      emoji: "🔐",
      description: "Launch planning with the Lumen team.",
      external: true,
      visibility: "private",
      kind,
      createdAt: now,
      head: { create: { createdAt: now } },
      teamMembers: {
        create: [{ memberId: BRUNO_MEMBER_ID, role: "owner", notificationMode: "relevant" }],
      },
    },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: `${connectionId}-post`,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument(postTitle),
      content: textDocument("Only people in the channel should read this."),
      createdAt: now,
      updatedAt: now,
    },
  });
  yield* db.teamConnection.create({
    data: {
      id: connectionId,
      status: "active",
      hostPeerId,
      createdByMemberId: BRUNO_MEMBER_ID,
      createdAt: now,
      secret: { create: { linkNonce, rotatedAt: now } },
      peers: {
        create: [
          {
            id: hostPeerId,
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
            joinedAt: now,
            createdAt: now,
          },
          {
            id: peerId,
            kind: provider,
            role: "peer",
            status: "active",
            chatChannelId: CHANNEL_IDS[provider],
            chatChannelName: "lumen-launch",
            chatChannelKind: "text",
            displayName: "Lumen",
            joinedAt: now,
            createdAt: now,
            rosterCount: roster.length,
            rosterSyncedAt: now,
          },
        ],
      },
    },
  });
  yield* db.connectChannelMember.createMany({
    data: Array.map(roster, ({ externalUserId, displayName }) => ({
      peerId,
      externalUserId,
      displayName,
      state: "present" as const,
      syncedAt: now,
    })),
  });

  return { connectionId, teamId, circleName, postTitle, linkNonce };
});

interface GatedConnectionRef {
  readonly connectionId: string;
  readonly teamId: string;
}

const clearGatedConnectionEffect = Effect.fn("e2e.shared.clearGatedConnection")(function* ({
  connectionId,
  teamId,
}: GatedConnectionRef) {
  const db = yield* PrismaService;

  yield* db.connectViewerSession.deleteMany({ where: { connectionId } });
  yield* db.teamConnectionPeer.deleteMany({ where: { connectionId } });
  yield* db.teamConnection.deleteMany({ where: { id: connectionId } });
  yield* db.team.deleteMany({ where: { id: teamId } });
});

const rotateGatedLinkEffect = Effect.fn("e2e.shared.rotateGatedLink")(function* (
  connectionId: string,
) {
  const db = yield* PrismaService;

  const linkNonce = mintNonce();

  yield* db.teamConnectionSecret.update({
    where: { connectionId },
    data: { linkNonce, rotatedAt: new Date(yield* Clock.currentTimeMillis) },
  });

  return deriveConnectKey({ nonce: linkNonce, connectionId });
});

const disconnect = Effect.flatMap(PrismaClientService, (client) =>
  Effect.promise(() => client.$disconnect()),
);

const SeedLayer = PrismaService.Default.pipe(Layer.provideMerge(LivePrismaLayer));

const runSeed = <A, E>(effect: Effect.Effect<A, E, PrismaService | PrismaClientService>) =>
  Effect.runPromise(effect.pipe(Effect.ensuring(disconnect), Effect.provide(SeedLayer)));

export const seedGatedConnection = async (options: SeedGatedConnectionOptions) => {
  const seeded = await runSeed(seedGatedConnectionEffect(options));
  const { connectionId, teamId } = seeded;

  return {
    ...seeded,
    view: { connectionId, key: deriveConnectKey({ nonce: seeded.linkNonce, connectionId }) },
    rotateLink: () => runSeed(rotateGatedLinkEffect(connectionId)),
    cleanup: () => runSeed(clearGatedConnectionEffect({ connectionId, teamId })),
  };
};
