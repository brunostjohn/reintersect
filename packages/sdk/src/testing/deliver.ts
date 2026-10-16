import type { HostState, Session } from "./state";
import { Array, Effect, Ref, Runtime, Schema } from "effect";
import { HandlerClients } from "#app/handlerClient";
import { signedDelivery } from "#app/signedDelivery";
import { fakeClients } from "./clients";
import { whileClockRuns } from "./clock";
import { TEST_APP_ID, TEST_INSTALL_TOKEN, TEST_SIGNING_SECRET } from "./defaults";
import { ReintersectTestDeliveryError } from "./errors";
import { nextId } from "./state";
import { ErrorBodySchema } from "./wire";

export interface SendOptions {
  readonly session: Session;
  readonly type: string;
  readonly data: unknown;
  readonly webhookId?: string;
}

export interface DeliverOptions<A, I> extends SendOptions {
  readonly result: Schema.Schema<A, I>;
}

export const deliveryFailed = (type: string, status: number, body: unknown) =>
  Schema.decodeUnknown(ErrorBodySchema)(body).pipe(
    Effect.match({
      onFailure: () => ({
        code: "unexpected_response",
        message: `The ${type} delivery answered ${status}.`,
        issues: undefined,
      }),
      onSuccess: ({ error }) => error,
    }),
    Effect.flatMap((error) =>
      Effect.fail(new ReintersectTestDeliveryError({ ...error, deliveryType: type, status })),
    ),
  );

export const send = Effect.fn("ReintersectTest.send")(function* (options: SendOptions) {
  const runtime = yield* Effect.runtime<never>();

  const { actor, state } = options.session;
  const webhookId = options.webhookId ?? (yield* nextId(state, "msg"));

  return yield* signedDelivery({
    spec: state.spec,
    type: options.type,
    data: options.data,
    secret: TEST_SIGNING_SECRET,
    parties: {
      deliveryId: yield* nextId(state, "dlv"),
      webhookId,
      appId: TEST_APP_ID,
      install: { ...state.install, config: state.config },
      installToken: TEST_INSTALL_TOKEN,
      actor: { memberId: actor.memberId, name: actor.name },
      locale: state.locale,
      timeZone: state.timeZone,
    },
    dedupe: state.dedupe,
    waitUntil: (task) => Runtime.runSync(runtime)(Ref.update(state.pending, Array.append(task))),
    withServices: state.withServices,
  }).pipe(
    Effect.provideService(HandlerClients, fakeClients(options.session, runtime)),
    Effect.withConfigProvider(state.env),
  );
});

export const deliver = Effect.fn("ReintersectTest.deliver")(function* <A, I>(
  options: DeliverOptions<A, I>,
) {
  const { status, answer } = yield* send(options);

  if (status !== 200) return yield* deliveryFailed(options.type, status, answer);
  return yield* Schema.decodeUnknown(options.result)(answer).pipe(Effect.orDie);
});

export const settle = (state: HostState): Effect.Effect<void> =>
  Effect.flatMap(Ref.getAndSet(state.pending, []), (tasks) =>
    Array.isEmptyReadonlyArray(tasks)
      ? Effect.void
      : whileClockRuns(Effect.promise(() => Promise.all(tasks))).pipe(
          Effect.zipRight(settle(state)),
        ),
  );
