import type { ReintersectAppDeliveryEnvelopeSchema } from "@reintersect/api/apps";
import type { InstallSession, InteractionGrant } from "./handlerClient";
import type { AppSpec, HandlerServices, PieceNeeds, WaitUntil } from "./specTypes";
import { Effect, Option, Record, Redacted, Schema } from "effect";
import { ReintersectAppConfigurationError } from "./errors";
import { HandlerClients, InstallAuth } from "./handlerClient";
import { validateWith } from "./handlers";
import { resolveEnv } from "./needs";
import { apiBaseUrl } from "./paths";

export interface DeliveryContext {
  readonly app: AppSpec;
  readonly envelope: typeof ReintersectAppDeliveryEnvelopeSchema.Type;
  readonly waitUntil: WaitUntil;
  readonly webhookId: string;
}

const installConfigOf = ({ envelope }: DeliveryContext) =>
  envelope.install.config === undefined
    ? Effect.fail(
        new ReintersectAppConfigurationError({
          message: "This delivery carries no install config for a piece that reads it.",
          variable: "install.config",
        }),
      )
    : Effect.succeed(envelope.install.config);

const InteractionDataSchema = Schema.Struct({
  block: Schema.Struct({ id: Schema.String }),
  interactionToken: Schema.String,
});

const interactionOf = ({ envelope }: DeliveryContext) =>
  Option.liftPredicate(envelope, ({ type }) => type === "block.action").pipe(
    Option.flatMap(({ data }) => Schema.decodeUnknownOption(InteractionDataSchema)(data)),
    Option.map(
      (data): InteractionGrant => ({
        blockId: data.block.id,
        token: Redacted.make(data.interactionToken),
      }),
    ),
  );

export const pieceServices = Effect.fn("ReintersectApp.pieceServices")(function* (
  delivery: DeliveryContext,
  needs: PieceNeeds,
) {
  const clients = yield* HandlerClients;

  const { app, envelope } = delivery;
  const env = yield* resolveEnv(
    Record.filter(app.options.env, (_, key) => Object.hasOwn(needs.env, key)),
  );
  const config =
    needs.config === undefined
      ? undefined
      : yield* validateWith(needs.config, yield* installConfigOf(delivery), "config");

  const session: InstallSession = {
    installId: envelope.install.id,
    baseUrl: yield* apiBaseUrl,
    auth: InstallAuth.Delivery({
      token: Redacted.make(envelope.installToken.token),
      expiresAt: envelope.installToken.expiresAt,
    }),
    ...Option.match(interactionOf(delivery), {
      onNone: () => ({}),
      onSome: (interaction) => ({ interaction }),
    }),
  };

  return {
    "~session": session,
    env,
    config,
    actor: envelope.actor,
    waitUntil: delivery.waitUntil,
    reintersect: clients.promise(session),
  } satisfies HandlerServices;
});
