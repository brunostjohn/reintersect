import type { LoadedIntegrationBlock } from "./access";
import type { IntegrationBlockNotifierService } from "./types";
import { RateLimiter } from "@effect/experimental";
import { Array, Context, Effect } from "effect";
import { appMayNotify } from "#services/apps/reach/policy";
import { isIntegrationBlockVisibleTo } from "./access";
import {
  INTEGRATION_BLOCK_NOTIFY_PER_WINDOW,
  INTEGRATION_BLOCK_NOTIFY_SCOPE,
  INTEGRATION_BLOCK_NOTIFY_WINDOW,
} from "./constants";

export class IntegrationBlockNotifier extends Context.Tag(
  "@reintersect/effect/IntegrationBlockNotifier",
)<IntegrationBlockNotifier, IntegrationBlockNotifierService>() {}

interface NotifyRequest {
  readonly memberId: string;
  readonly text: string;
}

const NOTIFY_RECIPIENT_CONCURRENCY = 4;

export const integrationNotifyBudgetKey = (installId: string) =>
  `integration-blocks:notify:${installId}`;

const withinBudget = Effect.fn("integrationBlocks.notifyBudget")(function* (
  installId: string,
  count: number,
) {
  const limiter = yield* RateLimiter.RateLimiter;

  return yield* limiter
    .consume({
      key: integrationNotifyBudgetKey(installId),
      limit: INTEGRATION_BLOCK_NOTIFY_PER_WINDOW,
      window: INTEGRATION_BLOCK_NOTIFY_WINDOW,
      tokens: count,
      onExceeded: "fail",
      algorithm: "fixed-window",
    })
    .pipe(
      Effect.as(true),
      Effect.catchTag("RateLimiterError", () => Effect.succeed(false)),
    );
});

export const sendBlockNotifications = Effect.fn("integrationBlocks.notify")(function* (
  block: LoadedIntegrationBlock,
  requests: ReadonlyArray<NotifyRequest>,
) {
  const notifier = yield* IntegrationBlockNotifier;

  if (!Array.contains(block.install.scopes, INTEGRATION_BLOCK_NOTIFY_SCOPE)) {
    return yield* Effect.logInfo("Dropped block notifications without notifications:write", {
      blockId: block.id,
    });
  }

  const unique = Array.filter(
    Array.dedupeWith(requests, (left, right) => left.memberId === right.memberId),
    ({ memberId }) => appMayNotify(block.install)(memberId),
  );
  const allowed = yield* Effect.filter(
    unique,
    ({ memberId }) => isIntegrationBlockVisibleTo(block.id, memberId),
    { concurrency: NOTIFY_RECIPIENT_CONCURRENCY },
  );

  if (!Array.isNonEmptyReadonlyArray(allowed)) return;

  const budgeted = yield* withinBudget(block.installId, allowed.length);

  yield* Effect.if(budgeted, {
    onTrue: () =>
      notifier.send(
        Array.map(allowed, ({ memberId, text }) => ({
          blockId: block.id,
          appId: block.appId,
          installId: block.installId,
          memberId,
          text,
        })),
      ),
    onFalse: () =>
      Effect.logWarning("Dropped block notifications over the install budget", {
        installId: block.installId,
        count: allowed.length,
      }),
  });
});
