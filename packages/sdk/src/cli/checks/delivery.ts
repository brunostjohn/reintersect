import type { AppSpec, BlockSpec } from "#app/specTypes";
import type { RenderCase } from "./types";
import {
  Array,
  Cause,
  ConfigProvider,
  Duration,
  Effect,
  Logger,
  LogLevel,
  Match,
  Option,
  Queue,
  Record,
  Schema,
} from "effect";
import { provideAppServices } from "#app/fetch";
import { makeDeliveryDedupe } from "#app/lifecycle";
import { SIGNING_SECRET_VARIABLE } from "#app/needs";
import { signedDelivery } from "#app/signedDelivery";
import { BlockTreeSchema, ErrorBodySchema } from "#testing/wire";
import { describeCause } from "./jsonSchema";

const CHECK_SIGNING_SECRET = "whsec_cmVpbnRlcnNlY3QtY2hlY2stbG9jYWwtc2lnbmluZy1rZXktMDEyMzQ=";

const RENDER_DEADLINE = Duration.seconds(5);

export interface DeliveryOptions {
  readonly spec: AppSpec;
  readonly block: BlockSpec;
  readonly renderCase: RenderCase;
  readonly env: Readonly<Record<string, string>>;
  readonly config: Option.Option<unknown>;
}

const RenderedAnswerSchema = Schema.Struct({
  tree: BlockTreeSchema,
  actions: Schema.Record({
    key: Schema.String,
    value: Schema.Struct({ name: Schema.String, args: Schema.optional(Schema.Unknown) }),
  }),
});

export type DeliveryAnswer =
  | { readonly _tag: "Rendered"; readonly answer: typeof RenderedAnswerSchema.Type }
  | {
      readonly _tag: "Failed";
      readonly error: (typeof ErrorBodySchema.Type)["error"];
      readonly logged: ReadonlyArray<string>;
    }
  | { readonly _tag: "TimedOut" };

const logPart = (part: unknown) =>
  Match.value(part).pipe(
    Match.when(Cause.isCause, (cause) => describeCause(Cause.squash(cause))),
    Match.orElse(describeCause),
  );

const capturingLogger = (queue: Queue.Queue<string>) =>
  Logger.make(({ logLevel, message }) => {
    if (LogLevel.greaterThanEqual(logLevel, LogLevel.Error)) {
      Queue.unsafeOffer(queue, Array.join(Array.map(Array.ensure(message), logPart), " "));
    }
  });

const answerOf = (status: number, answer: unknown, logged: ReadonlyArray<string>) =>
  (status === 200
    ? Effect.map(
        Schema.decodeUnknown(RenderedAnswerSchema)(answer),
        (rendered): DeliveryAnswer => ({ _tag: "Rendered", answer: rendered }),
      )
    : Effect.map(
        Schema.decodeUnknown(ErrorBodySchema)(answer),
        ({ error }): DeliveryAnswer => ({ _tag: "Failed", error, logged }),
      )
  ).pipe(Effect.orDie);

export const deliverRender = Effect.fn("cli.check.deliverRender")(function* (
  options: DeliveryOptions,
) {
  const dedupe = yield* makeDeliveryDedupe;
  const queue = yield* Queue.unbounded<string>();

  const { block, config, renderCase, spec } = options;
  const variables = new Map(
    Record.toEntries({ ...options.env, [SIGNING_SECRET_VARIABLE]: CHECK_SIGNING_SECRET }),
  );
  const delivered = yield* Effect.flatMap(provideAppServices(spec), (withServices) =>
    signedDelivery({
      spec,
      type: "block.render",
      data: {
        block: {
          id: `blk_check_${block.type}`,
          type: block.type,
          props: renderCase.props,
          state: renderCase.state,
          revision: 1,
        },
        mode: "interactive",
      },
      secret: CHECK_SIGNING_SECRET,
      parties: {
        deliveryId: `dlv_check_${block.type}_${renderCase.mode}`,
        webhookId: `msg_check_${block.type}_${renderCase.mode}`,
        appId: "app_check",
        install: {
          id: "inst_check",
          workspaceId: "ws_check",
          kind: "dev",
          config: Option.getOrUndefined(config),
        },
        installToken: "reiapp_check",
        actor: { memberId: "member_check", name: "Ada" },
        locale: "en",
        timeZone: "UTC",
      },
      dedupe,
      waitUntil: () => undefined,
      withServices,
    }),
  ).pipe(
    Effect.scoped,
    Effect.withConfigProvider(ConfigProvider.fromMap(variables)),
    Effect.provide(Logger.replace(Logger.defaultLogger, capturingLogger(queue))),
    Effect.timeoutOption(RENDER_DEADLINE),
  );
  const logged = yield* Queue.takeAll(queue);

  return yield* Option.match(delivered, {
    onNone: () => Effect.succeed<DeliveryAnswer>({ _tag: "TimedOut" }),
    onSome: ({ status, answer }) => answerOf(status, answer, Array.fromIterable(logged)),
  });
});
