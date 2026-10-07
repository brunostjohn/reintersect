import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Config, Effect, Redacted, Schema } from "effect";
import {
  AgentEnvironmentAuthenticationError,
  AgentEnvironmentDecryptionError,
  AgentEnvironmentEncryptionConfigurationError,
  AgentEnvironmentEncryptionError,
  type AgentEnvironmentScope,
} from "#schema/agentEnvironmentVariables";

const ENVELOPE_VERSION = 1;

const EnvelopeSchema = Schema.Struct({
  v: Schema.Literal(ENVELOPE_VERSION),
  iv: Schema.String,
  tag: Schema.String,
  ciphertext: Schema.String,
});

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

interface CryptoValueOptions {
  readonly key: Buffer;
  readonly aad: Buffer;
  readonly value: string;
}

interface DecryptValueOptions {
  readonly key: Buffer;
  readonly aad: Buffer;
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

const aad = (parts: ReadonlyArray<string>) => Buffer.from(JSON.stringify(parts));

const parseKey = (encoded: string) =>
  Effect.try({
    try: () => {
      const key = Buffer.from(encoded, "base64");
      if (key.length !== 32 || key.toString("base64") !== encoded) throw new Error();

      return key;
    },
    catch: () =>
      new AgentEnvironmentEncryptionConfigurationError({
        message: "AGENT_ENV_VARIABLE_ENCRYPTION_KEY must be canonical base64 for 32 bytes.",
      }),
  });

const encryptValue = Effect.fn("agentEnvironmentEncryption.encryptValue")(function* (
  options: CryptoValueOptions,
) {
  return yield* Effect.try({
    try: () => {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", options.key, iv);
      cipher.setAAD(options.aad);
      const ciphertext = Buffer.concat([cipher.update(options.value, "utf8"), cipher.final()]);

      return JSON.stringify({
        v: ENVELOPE_VERSION,
        iv: iv.toString("base64url"),
        tag: cipher.getAuthTag().toString("base64url"),
        ciphertext: ciphertext.toString("base64url"),
      });
    },
    catch: () =>
      new AgentEnvironmentEncryptionError({
        message: "The environment value could not be encrypted.",
      }),
  });
});

const decryptValue = Effect.fn("agentEnvironmentEncryption.decryptValue")(function* (
  options: DecryptValueOptions,
) {
  const envelope = yield* Schema.decodeUnknown(Schema.parseJson(EnvelopeSchema))(
    options.envelope,
  ).pipe(
    Effect.mapError(
      () =>
        new AgentEnvironmentDecryptionError({
          message: "The encrypted environment value is invalid.",
        }),
    ),
  );

  return yield* Effect.try({
    try: () => {
      const decipher = createDecipheriv(
        "aes-256-gcm",
        options.key,
        Buffer.from(envelope.iv, "base64url"),
      );
      decipher.setAAD(options.aad);
      decipher.setAuthTag(Buffer.from(envelope.tag, "base64url"));

      return Buffer.concat([
        decipher.update(Buffer.from(envelope.ciphertext, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    },
    catch: () =>
      new AgentEnvironmentAuthenticationError({
        message: "The encrypted environment value could not be authenticated.",
      }),
  });
});

export class AgentEnvironmentEncryption extends Effect.Service<AgentEnvironmentEncryption>()(
  "@reintersect/effect/AgentEnvironmentEncryption",
  {
    effect: Effect.gen(function* () {
      const configured = yield* Config.redacted("AGENT_ENV_VARIABLE_ENCRYPTION_KEY").pipe(
        Effect.mapError(
          () =>
            new AgentEnvironmentEncryptionConfigurationError({
              message: "AGENT_ENV_VARIABLE_ENCRYPTION_KEY is required.",
            }),
        ),
      );
      const key = yield* parseKey(Redacted.value(configured));

      return {
        encrypt: (options: EncryptVariableOptions) =>
          encryptValue({
            key,
            aad: aad([
              "agent-environment-variable-v1",
              options.variableId,
              options.scope.type,
              options.scope.id,
              options.key,
            ]),
            value: options.value,
          }),
        decrypt: (options: DecryptVariableOptions) =>
          decryptValue({
            key,
            aad: aad([
              "agent-environment-variable-v1",
              options.variableId,
              options.scope.type,
              options.scope.id,
              options.key,
            ]),
            envelope: options.envelope,
          }).pipe(Effect.map(Redacted.make)),
        encryptCommandEnvironment: (options: EncryptCommandEnvironmentOptions) =>
          encryptValue({
            key,
            aad: aad(["agent-command-environment-v1", options.commandId]),
            value: JSON.stringify(options.values),
          }),
        decryptCommandEnvironment: (options: DecryptCommandEnvironmentOptions) =>
          decryptValue({
            key,
            aad: aad(["agent-command-environment-v1", options.commandId]),
            envelope: options.envelope,
          }).pipe(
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
          encryptValue({
            key,
            aad: aad(["slack-import-token-v1", options.importId]),
            value: Redacted.value(options.token),
          }),
        decryptChatImportToken: (options: DecryptChatImportTokenOptions) =>
          decryptValue({
            key,
            aad: aad(["slack-import-token-v1", options.importId]),
            envelope: options.envelope,
          }).pipe(Effect.map(Redacted.make)),
        encryptChatImportBotToken: (options: EncryptChatImportTokenOptions) =>
          encryptValue({
            key,
            aad: aad(["slack-import-bot-v1", options.importId]),
            value: Redacted.value(options.token),
          }),
        decryptChatImportBotToken: (options: DecryptChatImportTokenOptions) =>
          decryptValue({
            key,
            aad: aad(["slack-import-bot-v1", options.importId]),
            envelope: options.envelope,
          }).pipe(Effect.map(Redacted.make)),
        encryptSlackConnectBotToken: (options: EncryptSlackConnectBotTokenOptions) =>
          encryptValue({
            key,
            aad: aad(["slack-connect-bot-v1", options.installationId]),
            value: Redacted.value(options.token),
          }),
        decryptSlackConnectBotToken: (options: DecryptSlackConnectBotTokenOptions) =>
          decryptValue({
            key,
            aad: aad(["slack-connect-bot-v1", options.installationId]),
            envelope: options.envelope,
          }).pipe(Effect.map(Redacted.make)),
        encryptDiscordConnectWebhookToken: (options: EncryptDiscordConnectWebhookTokenOptions) =>
          encryptValue({
            key,
            aad: aad(["discord-connect-webhook-v1", options.peerId]),
            value: Redacted.value(options.token),
          }),
        decryptDiscordConnectWebhookToken: (options: DecryptDiscordConnectWebhookTokenOptions) =>
          decryptValue({
            key,
            aad: aad(["discord-connect-webhook-v1", options.peerId]),
            envelope: options.envelope,
          }).pipe(Effect.map(Redacted.make)),
      };
    }),
  },
) {}
