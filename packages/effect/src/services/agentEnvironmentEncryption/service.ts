import { Effect, Redacted, Schema } from "effect";
import {
  AgentEnvironmentAuthenticationError,
  AgentEnvironmentDecryptionError,
  AgentEnvironmentEncryptionConfigurationError,
  AgentEnvironmentEncryptionError,
  type AgentEnvironmentScope,
} from "#schema/agentEnvironmentVariables";
import {
  aad,
  configuredKey,
  decryptValue,
  encryptValue,
} from "#services/agentEnvironmentEncryption/envelope";

const CommandEnvironmentSchema = Schema.Record({ key: Schema.String, value: Schema.String });

interface VariableCryptoOptions {
  readonly variableId: string;
  readonly scope: AgentEnvironmentScope;
  readonly key: string;
}

interface EncryptVariableOptions extends VariableCryptoOptions {
  readonly value: string;
}

interface DecryptVariableOptions extends VariableCryptoOptions {
  readonly envelope: string;
}

interface EncryptCommandEnvironmentOptions {
  readonly commandId: string;
  readonly values: Readonly<Record<string, string>>;
}

interface DecryptCommandEnvironmentOptions {
  readonly commandId: string;
  readonly envelope: string;
}

interface EncryptChatImportTokenOptions {
  readonly importId: string;
  readonly token: Redacted.Redacted<string>;
}

interface DecryptChatImportTokenOptions {
  readonly importId: string;
  readonly envelope: string;
}

interface EncryptSlackConnectBotTokenOptions {
  readonly installationId: string;
  readonly token: Redacted.Redacted<string>;
}

interface DecryptSlackConnectBotTokenOptions {
  readonly installationId: string;
  readonly envelope: string;
}

interface EncryptDiscordConnectWebhookTokenOptions {
  readonly peerId: string;
  readonly token: Redacted.Redacted<string>;
}

interface DecryptDiscordConnectWebhookTokenOptions {
  readonly peerId: string;
  readonly envelope: string;
}

export class AgentEnvironmentEncryption extends Effect.Service<AgentEnvironmentEncryption>()(
  "@reintersect/effect/AgentEnvironmentEncryption",
  {
    effect: Effect.gen(function* () {
      const key = yield* configuredKey("AGENT_ENV_VARIABLE_ENCRYPTION_KEY").pipe(
        Effect.catchTag(
          "SecretEnvelopeConfigurationError",
          ({ message }) => new AgentEnvironmentEncryptionConfigurationError({ message }),
        ),
      );

      const encrypt = (parts: ReadonlyArray<string>, value: string) =>
        encryptValue({ key, aad: aad(parts), value }).pipe(
          Effect.catchTag(
            "SecretEnvelopeEncryptionError",
            ({ message }) => new AgentEnvironmentEncryptionError({ message }),
          ),
        );
      const decrypt = (parts: ReadonlyArray<string>, envelope: string) =>
        decryptValue({ key, aad: aad(parts), envelope }).pipe(
          Effect.catchTags({
            SecretEnvelopeDecryptionError: ({ message }) =>
              new AgentEnvironmentDecryptionError({ message }),
            SecretEnvelopeAuthenticationError: ({ message }) =>
              new AgentEnvironmentAuthenticationError({ message }),
          }),
        );
      const variableAad = (options: VariableCryptoOptions) => [
        "agent-environment-variable-v1",
        options.variableId,
        options.scope.type,
        options.scope.id,
        options.key,
      ];

      return {
        encrypt: (options: EncryptVariableOptions) => encrypt(variableAad(options), options.value),
        decrypt: (options: DecryptVariableOptions) =>
          decrypt(variableAad(options), options.envelope).pipe(Effect.map(Redacted.make)),
        encryptCommandEnvironment: (options: EncryptCommandEnvironmentOptions) =>
          encrypt(
            ["agent-command-environment-v1", options.commandId],
            JSON.stringify(options.values),
          ),
        decryptCommandEnvironment: (options: DecryptCommandEnvironmentOptions) =>
          decrypt(["agent-command-environment-v1", options.commandId], options.envelope).pipe(
            Effect.flatMap((value) =>
              Schema.decodeUnknown(Schema.parseJson(CommandEnvironmentSchema))(value).pipe(
                Effect.mapError(
                  () =>
                    new AgentEnvironmentDecryptionError({
                      message: "The encrypted command environment is invalid.",
                    }),
                ),
              ),
            ),
            Effect.map(Redacted.make),
          ),
        encryptChatImportToken: (options: EncryptChatImportTokenOptions) =>
          encrypt(["slack-import-token-v1", options.importId], Redacted.value(options.token)),
        decryptChatImportToken: (options: DecryptChatImportTokenOptions) =>
          decrypt(["slack-import-token-v1", options.importId], options.envelope).pipe(
            Effect.map(Redacted.make),
          ),
        encryptChatImportBotToken: (options: EncryptChatImportTokenOptions) =>
          encrypt(["slack-import-bot-v1", options.importId], Redacted.value(options.token)),
        decryptChatImportBotToken: (options: DecryptChatImportTokenOptions) =>
          decrypt(["slack-import-bot-v1", options.importId], options.envelope).pipe(
            Effect.map(Redacted.make),
          ),
        encryptSlackConnectBotToken: (options: EncryptSlackConnectBotTokenOptions) =>
          encrypt(["slack-connect-bot-v1", options.installationId], Redacted.value(options.token)),
        decryptSlackConnectBotToken: (options: DecryptSlackConnectBotTokenOptions) =>
          decrypt(["slack-connect-bot-v1", options.installationId], options.envelope).pipe(
            Effect.map(Redacted.make),
          ),
        encryptDiscordConnectWebhookToken: (options: EncryptDiscordConnectWebhookTokenOptions) =>
          encrypt(["discord-connect-webhook-v1", options.peerId], Redacted.value(options.token)),
        decryptDiscordConnectWebhookToken: (options: DecryptDiscordConnectWebhookTokenOptions) =>
          decrypt(["discord-connect-webhook-v1", options.peerId], options.envelope).pipe(
            Effect.map(Redacted.make),
          ),
      };
    }),
  },
) {}
