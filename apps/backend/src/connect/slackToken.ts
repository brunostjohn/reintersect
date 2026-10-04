import { AgentEnvironmentEncryption } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export interface OpenSlackBotTokenOptions {
  readonly installationId: string;
  readonly envelope: Option.Option<string>;
}

export const openSlackBotToken = Effect.fn("connect.slack.openBotToken")(function* ({
  installationId,
  envelope,
}: OpenSlackBotTokenOptions) {
  const encryption = yield* AgentEnvironmentEncryption;

  const unreadable = (error: { readonly _tag: string }) =>
    Effect.logWarning("Could not open the Slack bot token", {
      installationId,
      causeTag: error._tag,
    }).pipe(Effect.as(Option.none()));

  return yield* Effect.transposeMapOption(envelope, (sealed) =>
    encryption.decryptSlackConnectBotToken({ installationId, envelope: sealed }),
  ).pipe(
    Effect.catchTags({
      AgentEnvironmentDecryptionError: unreadable,
      AgentEnvironmentAuthenticationError: unreadable,
    }),
  );
});
