import type {
  AppSecretBinding,
  OpenAppSecretOptions,
  SealAppSecretOptions,
} from "#services/agentEnvironmentEncryption/types";
import { Effect, Redacted } from "effect";
import {
  aad,
  configuredKeyRing,
  decryptValue,
  encryptValue,
} from "#services/agentEnvironmentEncryption/envelope";

const bindingAad = ({ purpose, subject }: AppSecretBinding) => aad([`${purpose}-v1`, ...subject]);

export class AppSecretsEncryption extends Effect.Service<AppSecretsEncryption>()(
  "@reintersect/effect/AppSecretsEncryption",
  {
    effect: Effect.gen(function* () {
      const ring = yield* configuredKeyRing("APP_SECRETS_ENCRYPTION_KEY");

      const open = (options: OpenAppSecretOptions) =>
        decryptValue({ ring, aad: bindingAad(options), envelope: options.envelope });

      return {
        seal: (options: SealAppSecretOptions) =>
          encryptValue({
            key: ring.current,
            aad: bindingAad(options),
            value: Redacted.value(options.value),
          }),
        open: (options: OpenAppSecretOptions) =>
          open(options).pipe(Effect.map(({ value }) => Redacted.make(value))),
        reseal: (options: OpenAppSecretOptions) =>
          open(options).pipe(
            Effect.flatMap(({ value, sealedWithCurrent }) =>
              encryptValue({ key: ring.current, aad: bindingAad(options), value }).pipe(
                Effect.unless(() => sealedWithCurrent),
              ),
            ),
          ),
      };
    }),
  },
) {}
