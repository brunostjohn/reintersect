import type {
  AppSecretBinding,
  OpenAppSecretOptions,
  SealAppSecretOptions,
} from "#services/agentEnvironmentEncryption/types";
import { Effect, Redacted } from "effect";
import {
  aad,
  configuredKey,
  decryptValue,
  encryptValue,
} from "#services/agentEnvironmentEncryption/envelope";

const bindingAad = ({ purpose, subject }: AppSecretBinding) => aad([`${purpose}-v1`, ...subject]);

export class AppSecretsEncryption extends Effect.Service<AppSecretsEncryption>()(
  "@reintersect/effect/AppSecretsEncryption",
  {
    effect: Effect.gen(function* () {
      const key = yield* configuredKey("APP_SECRETS_ENCRYPTION_KEY");

      return {
        seal: (options: SealAppSecretOptions) =>
          encryptValue({ key, aad: bindingAad(options), value: Redacted.value(options.value) }),
        open: (options: OpenAppSecretOptions) =>
          decryptValue({ key, aad: bindingAad(options), envelope: options.envelope }).pipe(
            Effect.map(Redacted.make),
          ),
      };
    }),
  },
) {}
