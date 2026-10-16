import type {
  IntegrationSecretBinding,
  IntegrationSecretColumns,
  IntegrationSecretField,
} from "#types/integrations";
import { Effect, Option, Record, Redacted } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { isSealedSecret } from "#services/agentEnvironmentEncryption/envelope";

const appSecretBinding = (
  { tier, ownerId, provider }: IntegrationSecretBinding,
  field: IntegrationSecretField,
) => ({ purpose: "integration-credential" as const, subject: [tier, ownerId, provider, field] });

interface TransformFieldOptions<F extends IntegrationSecretField> {
  readonly field: F;
  readonly value: string | null | undefined;
  readonly transform: (field: F, value: string) => Effect.Effect<string>;
}

const transformField = <F extends IntegrationSecretField>({
  field,
  value,
  transform,
}: TransformFieldOptions<F>) =>
  Option.match(Option.fromNullable(value), {
    onNone: () => Effect.succeed({}),
    onSome: (present) =>
      transform(field, present).pipe(Effect.map((next) => Record.singleton(field, next))),
  });

const transformColumns = <S extends IntegrationSecretColumns>(
  columns: S,
  transform: (field: IntegrationSecretField, value: string) => Effect.Effect<string>,
) =>
  Effect.all([
    transformField({ field: "accessToken", value: columns.accessToken, transform }),
    transformField({ field: "refreshToken", value: columns.refreshToken, transform }),
    transformField({ field: "webhookSecret", value: columns.webhookSecret, transform }),
  ]).pipe(
    Effect.map(([accessToken, refreshToken, webhookSecret]) => ({
      ...columns,
      ...accessToken,
      ...refreshToken,
      ...webhookSecret,
    })),
  );

export const sealIntegrationSecrets = Effect.fn("integrationSecrets.seal")(function* <
  S extends IntegrationSecretColumns,
>(binding: IntegrationSecretBinding, columns: S) {
  const encryption = yield* AppSecretsEncryption;

  return yield* transformColumns(columns, (field, value) =>
    isSealedSecret(value)
      ? Effect.succeed(value)
      : encryption
          .seal({ ...appSecretBinding(binding, field), value: Redacted.make(value) })
          .pipe(Effect.orDie),
  );
});

export const openIntegrationSecrets = Effect.fn("integrationSecrets.open")(function* <
  S extends IntegrationSecretColumns,
>(binding: IntegrationSecretBinding, columns: S) {
  const encryption = yield* AppSecretsEncryption;

  return yield* transformColumns(columns, (field, stored) =>
    isSealedSecret(stored)
      ? encryption
          .open({ ...appSecretBinding(binding, field), envelope: stored })
          .pipe(Effect.map(Redacted.value), Effect.orDie)
      : Effect.annotateCurrentSpan("integrationSecrets.legacyPlaintext", field).pipe(
          Effect.as(stored),
        ),
  );
});
