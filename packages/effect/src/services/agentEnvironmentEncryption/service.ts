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
  configuredKeyRing,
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

const variableAad = (options: VariableCryptoOptions) => [
  "agent-environment-variable-v1",
  options.variableId,
  options.scope.type,
  options.scope.id,
  options.key,
];

const commandEnvironmentAad = (commandId: string) => ["agent-command-environment-v1", commandId];

const chatImportTokenAad = (importId: string) => ["slack-import-token-v1", importId];

const chatImportBotTokenAad = (importId: string) => ["slack-import-bot-v1", importId];

const slackConnectBotTokenAad = (installationId: string) => [
  "slack-connect-bot-v1",
  installationId,
];

const discordConnectWebhookTokenAad = (peerId: string) => ["discord-connect-webhook-v1", peerId];

export class AgentEnvironmentEncryption extends Effect.Service<AgentEnvironmentEncryption>()(
  "@reintersect/effect/AgentEnvironmentEncryption",
  {
    effect: Effect.gen(function* () {
      const ring = yield* configuredKeyRing("AGENT_ENV_VARIABLE_ENCRYPTION_KEY").pipe(
        Effect.catchTag(
          "SecretEnvelopeConfigurationError",
          ({ message }) => new AgentEnvironmentEncryptionConfigurationError({ message }),
        ),
      );

      const encrypt = (parts: ReadonlyArray<string>, value: string) =>
        encryptValue({ key: ring.current, aad: aad(parts), value }).pipe(
          Effect.catchTag(
            "SecretEnvelopeEncryptionError",
            ({ message }) => new AgentEnvironmentEncryptionError({ message }),
          ),
        );
      const open = (parts: ReadonlyArray<string>, envelope: string) =>
        decryptValue({ ring, aad: aad(parts), envelope }).pipe(
          Effect.catchTags({
            SecretEnvelopeDecryptionError: ({ message }) =>
              new AgentEnvironmentDecryptionError({ message }),
            SecretEnvelopeAuthenticationError: ({ message }) =>
              new AgentEnvironmentAuthenticationError({ message }),
          }),
        );
      const decrypt = (parts: ReadonlyArray<string>, envelope: string) =>
        open(parts, envelope).pipe(Effect.map(({ value }) => value));
      const reseal = (parts: ReadonlyArray<string>, envelope: string) =>
        open(parts, envelope).pipe(
          Effect.flatMap(({ value, sealedWithCurrent }) =>
            encrypt(parts, value).pipe(Effect.unless(() => sealedWithCurrent)),
          ),
        );

      return {
        encrypt: (options: EncryptVariableOptions) => encrypt(variableAad(options), options.value),
        decrypt: (options: DecryptVariableOptions) =>
          decrypt(variableAad(options), options.envelope).pipe(Effect.map(Redacted.make)),
        reseal: (options: DecryptVariableOptions) => reseal(variableAad(options), options.envelope),
        encryptCommandEnvironment: (options: EncryptCommandEnvironmentOptions) =>
          encrypt(commandEnvironmentAad(options.commandId), JSON.stringify(options.values)),
        decryptCommandEnvironment: (options: DecryptCommandEnvironmentOptions) =>
          decrypt(commandEnvironmentAad(options.commandId), options.envelope).pipe(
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
        resealCommandEnvironment: (options: DecryptCommandEnvironmentOptions) =>
          reseal(commandEnvironmentAad(options.commandId), options.envelope),
        encryptChatImportToken: (options: EncryptChatImportTokenOptions) =>
          encrypt(chatImportTokenAad(options.importId), Redacted.value(options.token)),
        decryptChatImportToken: (options: DecryptChatImportTokenOptions) =>
          decrypt(chatImportTokenAad(options.importId), options.envelope).pipe(
            Effect.map(Redacted.make),
          ),
        resealChatImportToken: (options: DecryptChatImportTokenOptions) =>
          reseal(chatImportTokenAad(options.importId), options.envelope),
        encryptChatImportBotToken: (options: EncryptChatImportTokenOptions) =>
          encrypt(chatImportBotTokenAad(options.importId), Redacted.value(options.token)),
        decryptChatImportBotToken: (options: DecryptChatImportTokenOptions) =>
          decrypt(chatImportBotTokenAad(options.importId), options.envelope).pipe(
            Effect.map(Redacted.make),
          ),
        resealChatImportBotToken: (options: DecryptChatImportTokenOptions) =>
          reseal(chatImportBotTokenAad(options.importId), options.envelope),
        encryptSlackConnectBotToken: (options: EncryptSlackConnectBotTokenOptions) =>
          encrypt(slackConnectBotTokenAad(options.installationId), Redacted.value(options.token)),
        decryptSlackConnectBotToken: (options: DecryptSlackConnectBotTokenOptions) =>
          decrypt(slackConnectBotTokenAad(options.installationId), options.envelope).pipe(
            Effect.map(Redacted.make),
          ),
        resealSlackConnectBotToken: (options: DecryptSlackConnectBotTokenOptions) =>
          reseal(slackConnectBotTokenAad(options.installationId), options.envelope),
        encryptDiscordConnectWebhookToken: (options: EncryptDiscordConnectWebhookTokenOptions) =>
          encrypt(discordConnectWebhookTokenAad(options.peerId), Redacted.value(options.token)),
        decryptDiscordConnectWebhookToken: (options: DecryptDiscordConnectWebhookTokenOptions) =>
          decrypt(discordConnectWebhookTokenAad(options.peerId), options.envelope).pipe(
            Effect.map(Redacted.make),
          ),
        resealDiscordConnectWebhookToken: (options: DecryptDiscordConnectWebhookTokenOptions) =>
          reseal(discordConnectWebhookTokenAad(options.peerId), options.envelope),
      };
    }),
  },
) {}
