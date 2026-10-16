import type {
  AppDeliveryContext,
  AppDeliveryResponse,
  AppInteractiveCallOptions,
  AppInteractiveCompleted,
  AppInteractiveDeferred,
  AppInvocationDeferred,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import {
  REINTERSECT_APP_DEFERRED_STATUS,
  REINTERSECT_APP_INTERACTIVE_DEADLINE,
  ReintersectAppBlockActionDataSchema,
  ReintersectAppBlockActionResultSchema,
  ReintersectAppBlockInsertDataSchema,
  ReintersectAppBlockInsertResultSchema,
  ReintersectAppBlockRenderDataSchema,
  ReintersectAppBlockRenderResultSchema,
  ReintersectAppCommandRunDataSchema,
  ReintersectAppInvocationAnswerSchema,
  ReintersectAppInvocationDeferralSchema,
  ReintersectAppJsonObjectSchema,
  ReintersectAppMessageActionRunDataSchema,
  ReintersectAppReferenceResolveDataSchema,
  ReintersectAppReferenceResolveResultSchema,
  ReintersectAppReferenceSearchDataSchema,
  ReintersectAppReferenceSearchResultSchema,
  ReintersectAppSelectSearchDataSchema,
  ReintersectAppSelectSearchResultSchema,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Clock, type Duration, Effect, Either, Option, Schema } from "effect";
import { isLiveAppInstall } from "#services/apps/registry/installStatus";
import { logAndIgnoreFailure } from "#utils/logAndIgnoreFailure";
import { APP_INVOCATION_ANSWER_DEADLINE } from "./constants";
import { loadAppDeliveryActor, loadAppDeliveryContext } from "./context";
import {
  AppDeliveryInstallUnavailableError,
  AppDeliveryResponseInvalidError,
  AppDeliverySendError,
  AppDeliveryStatusError,
} from "./errors";
import { recordInteractiveDelivery } from "./log";
import { AppDeliveryTransport } from "./transport";

interface InteractiveExchange<Data, DataEncoded, Reply> {
  readonly type: string;
  readonly data: Schema.Schema<Data, DataEncoded>;
  readonly deadline?: Duration.Duration;
  readonly reply: (
    deliveryId: string,
    response: AppDeliveryResponse,
  ) => Effect.Effect<Reply, AppDeliveryResponseInvalidError | AppDeliveryStatusError>;
}

const currentDate = Effect.map(Clock.currentTimeMillis, (millis) => new Date(millis));

const isSuccessStatus = (status: number) => status >= 200 && status < 300;

const decodeResult = <Result, Encoded>(schema: Schema.Schema<Result, Encoded>, body: string) =>
  Schema.decodeUnknown(Schema.parseJson())(body).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new AppDeliveryResponseInvalidError({ reason: "NotJson" })),
    ),
    Effect.flatMap((json) =>
      Schema.decodeUnknown(schema)(json).pipe(
        Effect.catchTag("ParseError", () =>
          Effect.fail(new AppDeliveryResponseInvalidError({ reason: "SchemaMismatch" })),
        ),
      ),
    ),
  );

const completed =
  <Result, Encoded>(schema: Schema.Schema<Result, Encoded>) =>
  (deliveryId: string, response: AppDeliveryResponse) =>
    Effect.gen(function* () {
      if (!isSuccessStatus(response.status))
        return yield* new AppDeliveryStatusError({ status: response.status });
      if (response.status === REINTERSECT_APP_DEFERRED_STATUS)
        return yield* new AppDeliveryResponseInvalidError({ reason: "UnexpectedDeferral" });

      const result = yield* decodeResult(schema, response.body);

      return { _tag: "Completed", deliveryId, result } satisfies AppInteractiveCompleted<Result>;
    });

const completedOrDeferred =
  <Result, Encoded>(schema: Schema.Schema<Result, Encoded>) =>
  (deliveryId: string, response: AppDeliveryResponse) =>
    Effect.gen(function* () {
      if (response.status === REINTERSECT_APP_DEFERRED_STATUS)
        return { _tag: "Deferred", deliveryId } satisfies AppInteractiveDeferred;

      return yield* completed(schema)(deliveryId, response);
    });

const answeredOrDeferred = (deliveryId: string, response: AppDeliveryResponse) =>
  Effect.gen(function* () {
    if (response.status === REINTERSECT_APP_DEFERRED_STATUS) {
      const { streaming, visibility } = yield* decodeResult(
        ReintersectAppInvocationDeferralSchema,
        response.body,
      );

      return {
        _tag: "Deferred",
        deliveryId,
        visibility,
        streaming: streaming === true,
      } satisfies AppInvocationDeferred;
    }

    return yield* completed(ReintersectAppInvocationAnswerSchema)(deliveryId, response);
  });

const requireInteractiveInstall = ({ app, install }: AppDeliveryContext) =>
  Effect.gen(function* () {
    if (app.archivedAt !== null) {
      return yield* new AppDeliveryInstallUnavailableError({
        installId: install.id,
        reason: "AppArchived",
      });
    }

    if (!isLiveAppInstall(install.status)) {
      return yield* new AppDeliveryInstallUnavailableError({
        installId: install.id,
        reason: "Inactive",
      });
    }
  });

export class AppInteractiveDeliveries extends Effect.Service<AppInteractiveDeliveries>()(
  "@reintersect/effect/AppInteractiveDeliveries",
  {
    dependencies: [AppDeliveryTransport.Default],
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const transport = yield* AppDeliveryTransport;

      const exchange = <Data, DataEncoded, Reply>(
        spec: InteractiveExchange<Data, DataEncoded, Reply>,
      ) =>
        Effect.fn(`appInteractive.${spec.type}`)(
          function* (options: AppInteractiveCallOptions<Data>) {
            const deliveryId = yield* Effect.sync(createId);
            const context = yield* loadAppDeliveryContext(options.installId);

            yield* requireInteractiveInstall(context);

            const actor = yield* Effect.transposeMapOption(
              Option.fromNullable(options.actorMemberId),
              loadAppDeliveryActor,
            ).pipe(Effect.map(Option.flatten));
            const payload = yield* Schema.encode(Schema.parseJson(spec.data))(options.data).pipe(
              Effect.flatMap(
                Schema.decodeUnknown(Schema.parseJson(ReintersectAppJsonObjectSchema)),
              ),
              Effect.orDie,
            );
            const startedAt = yield* currentDate;

            const sent: Either.Either<AppDeliveryResponse, AppDeliverySendError> = yield* transport
              .body({
                context,
                deliveryId,
                type: spec.type,
                data: payload,
                occurredAt: startedAt,
                actor,
              })
              .pipe(
                Effect.flatMap((body) =>
                  transport.send({
                    context,
                    deliveryId,
                    deliveryClass: "interactive",
                    body,
                    timeout: spec.deadline ?? REINTERSECT_APP_INTERACTIVE_DEADLINE,
                  }),
                ),
                Effect.map(Either.right),
                Effect.catchIf(Schema.is(AppDeliverySendError), (error) =>
                  Effect.succeed(Either.left(error)),
                ),
              );
            const finishedAt = yield* currentDate;
            const outcome = yield* Effect.flatMap(sent, (response) =>
              spec.reply(deliveryId, response),
            ).pipe(Effect.either);

            yield* recordInteractiveDelivery({
              context,
              deliveryId,
              type: spec.type,
              payload,
              startedAt,
              finishedAt,
              sent,
              outcome,
            }).pipe(
              logAndIgnoreFailure({
                label: "Recording an app interactive delivery failed",
                context: { deliveryId },
              }),
            );

            return yield* outcome;
          },
          Effect.provideService(PrismaService, db),
        );

      return {
        blockRender: exchange({
          type: "block.render",
          data: ReintersectAppBlockRenderDataSchema,
          reply: completed(ReintersectAppBlockRenderResultSchema),
        }),
        blockAction: exchange({
          type: "block.action",
          data: ReintersectAppBlockActionDataSchema,
          reply: completedOrDeferred(ReintersectAppBlockActionResultSchema),
        }),
        blockInsert: exchange({
          type: "block.insert",
          data: ReintersectAppBlockInsertDataSchema,
          reply: completed(ReintersectAppBlockInsertResultSchema),
        }),
        selectSearch: exchange({
          type: "select.search",
          data: ReintersectAppSelectSearchDataSchema,
          reply: completed(ReintersectAppSelectSearchResultSchema),
        }),
        referenceResolve: exchange({
          type: "reference.resolve",
          data: ReintersectAppReferenceResolveDataSchema,
          reply: completed(ReintersectAppReferenceResolveResultSchema),
        }),
        referenceSearch: exchange({
          type: "reference.search",
          data: ReintersectAppReferenceSearchDataSchema,
          reply: completed(ReintersectAppReferenceSearchResultSchema),
        }),
        messageActionRun: exchange({
          type: "messageAction.run",
          data: ReintersectAppMessageActionRunDataSchema,
          deadline: APP_INVOCATION_ANSWER_DEADLINE,
          reply: answeredOrDeferred,
        }),
        commandRun: exchange({
          type: "command.run",
          data: ReintersectAppCommandRunDataSchema,
          deadline: APP_INVOCATION_ANSWER_DEADLINE,
          reply: answeredOrDeferred,
        }),
      };
    }),
  },
) {}
