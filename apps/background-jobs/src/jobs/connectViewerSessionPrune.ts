import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Clock, Effect } from "effect";
import { ConnectViewerSessionPruneDefinition } from "#jobDefinitions/connectViewerSessionPrune";
import { implementJob } from "#lib/jobs/index";

export const ConnectViewerSessionPrune = implementJob(ConnectViewerSessionPruneDefinition, {
  run: Effect.fn("ConnectViewerSessionPruneJob.run")(function* () {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const ended = yield* db.connectViewerSession.deleteMany({
      where: { OR: [{ expiresAt: { lte: now } }, { revokedAt: { not: null } }] },
    });
    const rotated = yield* db.$executeRaw(
      Prisma.sql`
        DELETE FROM "ConnectViewerSession" AS session
        USING "TeamConnectionSecret" AS secret
        WHERE secret."connectionId" = session."connectionId"
          AND session."linkNonceHash" <> encode(sha256(convert_to(secret."linkNonce", 'UTF8')), 'hex')
      `,
    );

    yield* Effect.annotateCurrentSpan({ ended: ended.count, rotated });
    yield* Effect.logInfo("Pruned connect viewer sessions", { ended: ended.count, rotated });
  }),
});
