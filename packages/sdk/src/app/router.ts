import type { DeliveryContext } from "./context";
import type { DeliveryDedupe } from "./lifecycle";
import type { ReintersectAppDeliveryError } from "./responses";
import type { AppSpec, WaitUntil } from "./specTypes";
import {
  REINTERSECT_APP_DEFERRED_STATUS,
  ReintersectAppBlockActionDataSchema,
  ReintersectAppBlockActionResultSchema,
  ReintersectAppBlockInsertDataSchema,
  ReintersectAppBlockInsertResultSchema,
  ReintersectAppBlockRenderDataSchema,
  ReintersectAppBlockRenderResultSchema,
  ReintersectAppCommandRunDataSchema,
  ReintersectAppDeliveryEnvelopeSchema,
  ReintersectAppInvocationAnswerSchema,
  ReintersectAppMessageActionRunDataSchema,
  ReintersectAppReferenceResolveDataSchema,
  ReintersectAppReferenceResolveResultSchema,
  ReintersectAppReferenceSearchDataSchema,
  ReintersectAppReferenceSearchResultSchema,
  ReintersectAppSelectSearchDataSchema,
  ReintersectAppSelectSearchResultSchema,
} from "@reintersect/api/apps";
import { Array, Effect, Match, Option, Schema } from "effect";
import { ReintersectAppConfigurationError, ReintersectAppDeliveryInvalidError } from "./errors";
import { blockAction, blockInsert, blockRender, selectSearch } from "./interactive";
import { deferralOf } from "./invocationAnswers";
import { lifecycleEvent } from "./lifecycle";
import { commandRun, messageActionRun } from "./messageActions";
import { signingSecret } from "./needs";
import { encodeResult } from "./outcomes";
import { INGRESS_HEADER } from "./paths";
import { referenceResolve, referenceSearch } from "./references";
import { errorResponse, jsonResponse, logFailure, notFound } from "./responses";
import { verifyDelivery, WEBHOOK_SIGNATURE_HEADER } from "./webhookSignature";

const DELIVERY_INGRESS: ReadonlyArray<string | null> = [null, "dispatch"];

export interface RouterRequest {
  readonly method: string;
  readonly headers: Headers;
  readonly body: Effect.Effect<string, ReintersectAppDeliveryInvalidError>;
}

export interface RouterRuntime {
  readonly app: AppSpec;
  readonly dedupe: DeliveryDedupe;
  readonly waitUntil: WaitUntil;
}

interface Exchange<Data, DataEncoded> {
  readonly data: Schema.Schema<Data, DataEncoded>;
  readonly run: (
    delivery: DeliveryContext,
    data: Data,
  ) => Effect.Effect<unknown, ReintersectAppDeliveryError>;
  readonly result: Schema.Schema.AnyNoContext;
}

const invalid = (message: string, reason: ReintersectAppDeliveryInvalidError["reason"]) =>
  new ReintersectAppDeliveryInvalidError({ message, reason });

const exchange = <Data, DataEncoded>(
  delivery: DeliveryContext,
  dedupe: DeliveryDedupe,
  spec: Exchange<Data, DataEncoded>,
) =>
  dedupe.claim(delivery.webhookId).pipe(
    Effect.filterOrFail(
      (fresh) => fresh,
      () => invalid(`The ${delivery.envelope.type} delivery was already handled.`, "replayed"),
    ),
    Effect.zipRight(
      Schema.decodeUnknown(spec.data)(delivery.envelope.data).pipe(
        Effect.mapError(() =>
          invalid(`The ${delivery.envelope.type} delivery data is malformed.`, "data"),
        ),
      ),
    ),
    Effect.flatMap((data) => spec.run(delivery, data)),
    Effect.filterOrElse(
      (result) => Option.isSome(deferralOf(result)),
      (result) => encodeResult(spec.result, result, delivery.envelope.type),
    ),
  );

const dispatch = (delivery: DeliveryContext, raw: unknown, runtime: RouterRuntime) =>
  Match.value(delivery.envelope.type).pipe(
    Match.when("block.render", () =>
      exchange(delivery, runtime.dedupe, {
        data: ReintersectAppBlockRenderDataSchema,
        run: blockRender,
        result: ReintersectAppBlockRenderResultSchema,
      }),
    ),
    Match.when("block.action", () =>
      exchange(delivery, runtime.dedupe, {
        data: ReintersectAppBlockActionDataSchema,
        run: blockAction,
        result: ReintersectAppBlockActionResultSchema,
      }),
    ),
    Match.when("block.insert", () =>
      exchange(delivery, runtime.dedupe, {
        data: ReintersectAppBlockInsertDataSchema,
        run: blockInsert,
        result: ReintersectAppBlockInsertResultSchema,
      }),
    ),
    Match.when("select.search", () =>
      exchange(delivery, runtime.dedupe, {
        data: ReintersectAppSelectSearchDataSchema,
        run: selectSearch,
        result: ReintersectAppSelectSearchResultSchema,
      }),
    ),
    Match.when("reference.resolve", () =>
      exchange(delivery, runtime.dedupe, {
        data: ReintersectAppReferenceResolveDataSchema,
        run: referenceResolve,
        result: ReintersectAppReferenceResolveResultSchema,
      }),
    ),
    Match.when("reference.search", () =>
      exchange(delivery, runtime.dedupe, {
        data: ReintersectAppReferenceSearchDataSchema,
        run: referenceSearch,
        result: ReintersectAppReferenceSearchResultSchema,
      }),
    ),
    Match.when("messageAction.run", () =>
      exchange(delivery, runtime.dedupe, {
        data: ReintersectAppMessageActionRunDataSchema,
        run: messageActionRun,
        result: ReintersectAppInvocationAnswerSchema,
      }),
    ),
    Match.when("command.run", () =>
      exchange(delivery, runtime.dedupe, {
        data: ReintersectAppCommandRunDataSchema,
        run: commandRun,
        result: ReintersectAppInvocationAnswerSchema,
      }),
    ),
    Match.orElse(() => lifecycleEvent(delivery, raw, runtime.dedupe)),
  );

const handleDelivery = Effect.fn("ReintersectApp.handleDelivery")(function* (
  runtime: RouterRuntime,
  request: RouterRequest,
) {
  const body = yield* request.body;
  const secret = yield* signingSecret.pipe(
    Effect.tapError((error) => Effect.logError(error.message)),
    Effect.mapError(
      () =>
        new ReintersectAppConfigurationError({
          message: "The app cannot verify deliveries yet.",
          variable: "signing secret",
        }),
    ),
  );
  const { webhookId } = yield* verifyDelivery({ secret, headers: request.headers, body });
  const raw = yield* Effect.try({
    try: () => JSON.parse(body) as unknown,
    catch: () => invalid("The delivery body is not JSON.", "not-json"),
  });
  const envelope = yield* Schema.decodeUnknown(ReintersectAppDeliveryEnvelopeSchema)(raw).pipe(
    Effect.mapError(() => invalid("The delivery envelope is malformed.", "envelope")),
  );

  yield* Effect.annotateCurrentSpan({
    "app.delivery_id": webhookId,
    "app.delivery_type": envelope.type,
  });
  const result = yield* dispatch(
    {
      app: runtime.app,
      envelope,
      waitUntil: runtime.waitUntil,
      webhookId,
    },
    raw,
    runtime,
  );

  return Option.match(deferralOf(result), {
    onNone: () => jsonResponse(200, result),
    onSome: (deferral) => jsonResponse(REINTERSECT_APP_DEFERRED_STATUS, deferral),
  });
});

export const routeRequest = Effect.fn("ReintersectApp.routeRequest")(function* (
  runtime: RouterRuntime,
  request: RouterRequest,
) {
  if (!Array.contains(DELIVERY_INGRESS, request.headers.get(INGRESS_HEADER))) return notFound();
  if (request.method !== "POST" || !request.headers.has(WEBHOOK_SIGNATURE_HEADER))
    return notFound();

  return yield* handleDelivery(runtime, request).pipe(
    Effect.tapError(logFailure("Reintersect delivery failed")),
    Effect.catchAll((error) => Effect.succeed(errorResponse(error))),
  );
});
