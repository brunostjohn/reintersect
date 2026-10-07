import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Redacted } from "effect";
import { AgentEnvironmentEncryption } from "./service";

const key = Buffer.alloc(32, 7).toString("base64");
const withEncryptionKey = <A, E, R>(effect: Effect.Effect<A, E, R>, encryptionKey: string) =>
  effect.pipe(
    Effect.provide(AgentEnvironmentEncryption.Default),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", encryptionKey]])),
    ),
  );
const withEncryption = <A, E, R>(effect: Effect.Effect<A, E, R>) => withEncryptionKey(effect, key);

describe("AgentEnvironmentEncryption", () => {
  it.effect("round trips a variable value and binds its metadata", () =>
    withEncryption(
      Effect.gen(function* () {
        const encryption = yield* AgentEnvironmentEncryption;
        const scope = { type: "organization" as const, id: "org-1" };
        const envelope = yield* encryption.encrypt({
          variableId: "variable-1",
          scope,
          key: "API_TOKEN",
          value: "secret-value",
        });
        const secondEnvelope = yield* encryption.encrypt({
          variableId: "variable-1",
          scope,
          key: "API_TOKEN",
          value: "secret-value",
        });
        const value = yield* encryption.decrypt({
          variableId: "variable-1",
          scope,
          key: "API_TOKEN",
          envelope,
        });
        const error = yield* encryption
          .decrypt({
            variableId: "variable-1",
            scope,
            key: "OTHER_TOKEN",
            envelope,
          })
          .pipe(Effect.flip);

        expect(Redacted.value(value)).toBe("secret-value");
        expect(secondEnvelope).not.toBe(envelope);
        expect(error._tag).toBe("AgentEnvironmentAuthenticationError");
      }),
    ),
  );

  it.effect("round trips a command environment and binds the command id", () =>
    withEncryption(
      Effect.gen(function* () {
        const encryption = yield* AgentEnvironmentEncryption;
        const envelope = yield* encryption.encryptCommandEnvironment({
          commandId: "command-1",
          values: { API_TOKEN: "secret", NODE_ENV: "test" },
        });
        const values = yield* encryption.decryptCommandEnvironment({
          commandId: "command-1",
          envelope,
        });
        const error = yield* encryption
          .decryptCommandEnvironment({ commandId: "command-2", envelope })
          .pipe(Effect.flip);

        expect(Redacted.value(values)).toEqual({ API_TOKEN: "secret", NODE_ENV: "test" });
        expect(error._tag).toBe("AgentEnvironmentAuthenticationError");
      }),
    ),
  );

  it.effect("round trips a Slack import token and binds the import id", () =>
    withEncryption(
      Effect.gen(function* () {
        const encryption = yield* AgentEnvironmentEncryption;
        const envelope = yield* encryption.encryptChatImportToken({
          importId: "import-1",
          token: Redacted.make("xoxp-secret"),
        });
        const token = yield* encryption.decryptChatImportToken({
          importId: "import-1",
          envelope,
        });
        const wrongImport = yield* encryption
          .decryptChatImportToken({ importId: "import-2", envelope })
          .pipe(Effect.flip);

        expect(Redacted.value(token)).toBe("xoxp-secret");
        expect(envelope).not.toContain("xoxp-secret");
        expect(wrongImport._tag).toBe("AgentEnvironmentAuthenticationError");
      }),
    ),
  );

  it.effect("round trips a Slack import bot token apart from the user token", () =>
    withEncryption(
      Effect.gen(function* () {
        const encryption = yield* AgentEnvironmentEncryption;

        const envelope = yield* encryption.encryptChatImportBotToken({
          importId: "import-1",
          token: Redacted.make("xoxb-secret"),
        });
        const token = yield* encryption.decryptChatImportBotToken({
          importId: "import-1",
          envelope,
        });
        const wrongImport = yield* encryption
          .decryptChatImportBotToken({ importId: "import-2", envelope })
          .pipe(Effect.flip);
        const asUserToken = yield* encryption
          .decryptChatImportToken({ importId: "import-1", envelope })
          .pipe(Effect.flip);

        expect(Redacted.value(token)).toBe("xoxb-secret");
        expect(envelope).not.toContain("xoxb-secret");
        expect(wrongImport._tag).toBe("AgentEnvironmentAuthenticationError");
        expect(asUserToken._tag).toBe("AgentEnvironmentAuthenticationError");
      }),
    ),
  );

  it.effect("round trips a Discord Connect webhook token and binds the peer id", () =>
    withEncryption(
      Effect.gen(function* () {
        const encryption = yield* AgentEnvironmentEncryption;

        const envelope = yield* encryption.encryptDiscordConnectWebhookToken({
          peerId: "peer-1",
          token: Redacted.make("webhook-secret"),
        });
        const token = yield* encryption.decryptDiscordConnectWebhookToken({
          peerId: "peer-1",
          envelope,
        });
        const wrongPeer = yield* encryption
          .decryptDiscordConnectWebhookToken({ peerId: "peer-2", envelope })
          .pipe(Effect.flip);
        const asSlackBotToken = yield* encryption
          .decryptSlackConnectBotToken({ installationId: "peer-1", envelope })
          .pipe(Effect.flip);

        expect(Redacted.value(token)).toBe("webhook-secret");
        expect(envelope).not.toContain("webhook-secret");
        expect(wrongPeer._tag).toBe("AgentEnvironmentAuthenticationError");
        expect(asSlackBotToken._tag).toBe("AgentEnvironmentAuthenticationError");
      }),
    ),
  );

  it.effect("rejects a Slack import token envelope sealed under another purpose", () =>
    withEncryption(
      Effect.gen(function* () {
        const encryption = yield* AgentEnvironmentEncryption;
        const envelope = yield* encryption.encryptCommandEnvironment({
          commandId: "import-1",
          values: { TOKEN: "secret" },
        });
        const error = yield* encryption
          .decryptChatImportToken({ importId: "import-1", envelope })
          .pipe(Effect.flip);

        expect(error._tag).toBe("AgentEnvironmentAuthenticationError");
      }),
    ),
  );

  it.effect("rejects ciphertext encrypted with another key", () => {
    const otherKey = Buffer.alloc(32, 8).toString("base64");

    return withEncryption(
      Effect.gen(function* () {
        const encryption = yield* AgentEnvironmentEncryption;
        const envelope = yield* encryption.encrypt({
          variableId: "variable-1",
          scope: { type: "member", id: "member-1" },
          key: "TOKEN",
          value: "secret",
        });
        const error = yield* withEncryptionKey(
          Effect.gen(function* () {
            const otherEncryption = yield* AgentEnvironmentEncryption;
            return yield* otherEncryption.decrypt({
              variableId: "variable-1",
              scope: { type: "member", id: "member-1" },
              key: "TOKEN",
              envelope,
            });
          }),
          otherKey,
        ).pipe(Effect.flip);

        expect(error._tag).toBe("AgentEnvironmentAuthenticationError");
      }),
    );
  });

  it.effect("reports invalid configuration and malformed envelopes semantically", () =>
    Effect.gen(function* () {
      const configurationError = yield* withEncryptionKey(
        Effect.asVoid(AgentEnvironmentEncryption),
        "not-a-key",
      ).pipe(Effect.flip);
      const decryptionError = yield* withEncryption(
        Effect.gen(function* () {
          const encryption = yield* AgentEnvironmentEncryption;
          return yield* encryption.decrypt({
            variableId: "variable-1",
            scope: { type: "member", id: "member-1" },
            key: "TOKEN",
            envelope: "not-an-envelope",
          });
        }),
      ).pipe(Effect.flip);

      expect(configurationError._tag).toBe("AgentEnvironmentEncryptionConfigurationError");
      expect(decryptionError._tag).toBe("AgentEnvironmentDecryptionError");
    }),
  );
});
