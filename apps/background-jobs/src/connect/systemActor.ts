import type { Prisma, TeamConnectionPeer } from "@reintersect/database/generatedClient";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { Effect } from "effect";

export interface EnsureConnectionSystemActorOptions {
  readonly tx: Prisma.TransactionClient;
  readonly peer: TeamConnectionPeer;
  readonly originOrgName: string;
}

export const ensureConnectionSystemActor = Effect.fn("connect.ensureConnectionSystemActor")(
  function* ({ peer, originOrgName }: EnsureConnectionSystemActorOptions) {
    const db = yield* PrismaService;

    const externalUserId = `system:${peer.connectionId}`;
    const profile = {
      displayName: originOrgName,
      avatarUrl: peer.avatarUrl,
      externalWorkspaceName: originOrgName,
    };

    return yield* db.actor.upsert({
      where: { sourcePeerId_externalUserId: { sourcePeerId: peer.id, externalUserId } },
      create: { kind: "external", sourcePeerId: peer.id, externalUserId, ...profile },
      update: profile,
      select: { id: true },
    });
  },
  (effect, { tx }) => Effect.provideService(effect, PrismaTransactionClientService, tx),
);
