import type { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import type { AppDeliveryContext, AppDeliveryResponse } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, Option, Record } from "effect";
import { APP_INTERACTION_TOKEN_FIELD } from "./constants";
import {
  type AppDeliverySendError,
  type AppInteractiveDeliveryError,
  appDeliveryFailureCode,
} from "./errors";

interface RecordInteractiveDeliveryOptions {
  readonly context: AppDeliveryContext;
  readonly deliveryId: string;
  readonly type: string;
  readonly payload: typeof ReintersectAppJsonObjectSchema.Type;
  readonly startedAt: Date;
  readonly finishedAt: Date;
  readonly sent: Either.Either<AppDeliveryResponse, AppDeliverySendError>;
  readonly outcome: Either.Either<unknown, AppInteractiveDeliveryError>;
}

export const recordInteractiveDelivery = Effect.fn("appInteractive.record")(function* ({
  context,
  deliveryId,
  type,
  payload,
  startedAt,
  finishedAt,
  sent,
  outcome,
}: RecordInteractiveDeliveryOptions) {
  const db = yield* PrismaService;

  const failure = Either.getLeft(outcome);
  const failed = Option.isSome(failure);

  yield* db.appDelivery.create({
    data: {
      id: deliveryId,
      appId: context.app.id,
      installId: context.install.id,
      versionId: context.version.id,
      class: "Interactive",
      type,
      payload: Record.remove(payload, APP_INTERACTION_TOKEN_FIELD),
      status: failed ? "Failed" : "Delivered",
      attempts: 1,
      nextAttemptAt: startedAt,
      attemptStartedAt: startedAt,
      lastError: Option.getOrNull(Option.map(failure, appDeliveryFailureCode)),
      responseStatus: Option.getOrNull(Option.map(Either.getRight(sent), ({ status }) => status)),
      latencyMs: finishedAt.getTime() - startedAt.getTime(),
      deliveredAt: failed ? null : finishedAt,
    },
    select: { id: true },
  });
});
