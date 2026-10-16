import type { IntegrationBlockActor } from "./access";
import { PrismaService } from "@reintersect/database";
import { Duration, Effect, Option } from "effect";
import { isUsableAppInstall } from "#services/apps/registry/installStatus";
import { authorizeIntegrationBlock, loadIntegrationBlock } from "./access";
import { currentDate } from "./clock";
import { rerenderIntegrationBlock } from "./rerender";

const REFRESH_RETRY_AFTER = Duration.minutes(1);

export interface RefreshIntegrationBlockOptions {
  readonly blockId: string;
  readonly actor: IntegrationBlockActor;
}

export const refreshIntegrationBlock = Effect.fn("integrationBlocks.refresh")(function* ({
  blockId,
  actor,
}: RefreshIntegrationBlockOptions) {
  const db = yield* PrismaService;

  const block = yield* loadIntegrationBlock(blockId);

  yield* authorizeIntegrationBlock(block, actor);

  const now = yield* currentDate;
  const due =
    block.staleAfter !== null &&
    block.staleAfter <= now &&
    !block.final &&
    block.removedAt === null &&
    block.data !== null &&
    isUsableAppInstall(block.install);

  if (!due) return { refreshed: false };

  const { count } = yield* db.integrationBlock.updateMany({
    where: { id: blockId, staleAfter: { lte: now }, final: false },
    data: { staleAfter: new Date(now.getTime() + Duration.toMillis(REFRESH_RETRY_AFTER)) },
  });

  if (count === 0) return { refreshed: false };

  return yield* rerenderIntegrationBlock({
    block,
    state: Option.none(),
    actorMemberId: Option.some(actor.memberId),
  }).pipe(
    Effect.as({ refreshed: true }),
    Effect.catchAll((error) =>
      Effect.logWarning("Refreshing a stale block failed", { blockId, reason: error._tag }).pipe(
        Effect.as({ refreshed: false }),
      ),
    ),
  );
});
