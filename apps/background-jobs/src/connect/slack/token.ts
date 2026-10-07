import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { ConnectApplyPeerTerminalError } from "#connect/types";

export const slackBotToken = Effect.fn("connect.slack.botToken")(function* (
  installationId: string,
) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const secret = yield* db.connectChatInstallationSecret.findUnique({
    where: { installationId },
    select: { tokenEnvelope: true },
  });
  const envelope = yield* Option.match(Option.fromNullable(secret), {
    onNone: () => Effect.fail(new ConnectApplyPeerTerminalError({ code: "slack_token_missing" })),
    onSome: ({ tokenEnvelope }) => Effect.succeed(tokenEnvelope),
  });

  return yield* encryption.decryptSlackConnectBotToken({ installationId, envelope }).pipe(
    Effect.catchTags({
      AgentEnvironmentDecryptionError: () =>
        new ConnectApplyPeerTerminalError({ code: "slack_token_invalid" }),
      AgentEnvironmentAuthenticationError: () =>
        new ConnectApplyPeerTerminalError({ code: "slack_token_invalid" }),
    }),
  );
});
