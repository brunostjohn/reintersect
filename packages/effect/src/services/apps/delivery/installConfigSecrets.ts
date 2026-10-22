import type { ReintersectAppJsonObject } from "@reintersect/api/apps";
import type { ReintersectJsonValue } from "@reintersect/api/schemas";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { ReintersectJsonValueSchema } from "@reintersect/api/schemas";
import { Array, Effect, Option, Record, Redacted, Schema } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import { AppInstallConfigUnreadableError } from "./errors";

export interface SealInstallConfigSecretsOptions {
  readonly installId: string;
  readonly config: ReintersectAppJsonObject;
  readonly secretKeys: ReadonlyArray<string>;
}

export interface OpenInstallConfigSecretsOptions {
  readonly installId: string;
  readonly config: ReintersectAppJsonObject;
}

export interface OpenDeliveryDataSecretsOptions {
  readonly installId: string;
  readonly data: unknown;
}

const SealedInstallConfigValueSchema = Schema.Struct({ $sealed: Schema.String });

const isSealedInstallConfigValue = Schema.is(SealedInstallConfigValueSchema, {
  exact: true,
  onExcessProperty: "error",
});

const DeliveryDataWithConfigSchema = Schema.Struct(
  { config: ReintersectAppJsonObjectSchema },
  Schema.Record({ key: Schema.String, value: Schema.Unknown }),
);

const StoredDeliveryPayloadWithConfigSchema = Schema.Struct(
  { config: ReintersectAppJsonObjectSchema },
  Schema.Record({ key: Schema.String, value: ReintersectJsonValueSchema }),
);

const decodeOpenedValue = Schema.decode(Schema.parseJson(ReintersectJsonValueSchema));

const binding = (installId: string, key: string) =>
  ({ purpose: "app-install-config", subject: [installId, key] }) as const;

export const sealInstallConfigSecrets = Effect.fn("appInstallConfig.sealSecrets")(function* ({
  installId,
  config,
  secretKeys,
}: SealInstallConfigSecretsOptions) {
  const encryption = yield* AppSecretsEncryption;

  const entries = yield* Effect.forEach(Record.toEntries(config), ([key, value]) =>
    Effect.if(Array.contains(secretKeys, key) && !isSealedInstallConfigValue(value), {
      onTrue: () =>
        encryption
          .seal({ ...binding(installId, key), value: Redacted.make(JSON.stringify(value)) })
          .pipe(
            Effect.map((envelope): [string, ReintersectJsonValue] => [key, { $sealed: envelope }]),
          ),
      onFalse: () => Effect.succeed<[string, ReintersectJsonValue]>([key, value]),
    }),
  ).pipe(Effect.orDie);

  return Record.fromEntries(entries) satisfies ReintersectAppJsonObject;
});

export const openInstallConfigSecrets = Effect.fn("appInstallConfig.openSecrets")(function* ({
  installId,
  config,
}: OpenInstallConfigSecretsOptions) {
  const encryption = yield* AppSecretsEncryption;

  const entries = yield* Effect.forEach(Record.toEntries(config), ([key, value]) =>
    Option.match(Option.liftPredicate(value, isSealedInstallConfigValue), {
      onNone: () => Effect.succeed<[string, ReintersectJsonValue]>([key, value]),
      onSome: ({ $sealed }) =>
        encryption.open({ ...binding(installId, key), envelope: $sealed }).pipe(
          Effect.flatMap((opened) => decodeOpenedValue(Redacted.value(opened))),
          Effect.map((opened): [string, ReintersectJsonValue] => [key, opened]),
        ),
    }),
  ).pipe(Effect.mapError(() => new AppInstallConfigUnreadableError({ installId })));

  return Record.fromEntries(entries) satisfies ReintersectAppJsonObject;
});

export const openDeliveryDataSecrets = Effect.fn("appInstallConfig.openDeliveryData")(function* ({
  installId,
  data,
}: OpenDeliveryDataSecretsOptions) {
  return yield* Option.match(Schema.decodeUnknownOption(DeliveryDataWithConfigSchema)(data), {
    onNone: () => Effect.succeed(data),
    onSome: (withConfig) =>
      openInstallConfigSecrets({ installId, config: withConfig.config }).pipe(
        Effect.map((config) => ({ ...withConfig, config })),
      ),
  });
});

export const resealInstallConfigSecrets = Effect.fn("appInstallConfig.resealSecrets")(function* ({
  installId,
  config,
}: OpenInstallConfigSecretsOptions) {
  const encryption = yield* AppSecretsEncryption;

  const resealed = yield* Effect.forEach(Record.toEntries(config), ([key, value]) =>
    Option.match(Option.liftPredicate(value, isSealedInstallConfigValue), {
      onNone: () => Effect.succeed(Option.none<[string, ReintersectJsonValue]>()),
      onSome: ({ $sealed }) =>
        encryption
          .reseal({ ...binding(installId, key), envelope: $sealed })
          .pipe(
            Effect.map(
              Option.map((envelope): [string, ReintersectJsonValue] => [
                key,
                { $sealed: envelope },
              ]),
            ),
          ),
    }),
  );

  return Option.map(
    Option.liftPredicate(Array.getSomes(resealed), Array.isNonEmptyArray),
    (entries) => ({ ...config, ...Record.fromEntries(entries) }) satisfies ReintersectAppJsonObject,
  );
});

export const resealDeliveryDataSecrets = Effect.fn("appInstallConfig.resealDeliveryData")(
  function* ({ installId, data }: OpenDeliveryDataSecretsOptions) {
    return yield* Option.match(
      Schema.decodeUnknownOption(StoredDeliveryPayloadWithConfigSchema)(data),
      {
        onNone: () => Effect.succeed(Option.none<ReintersectAppJsonObject>()),
        onSome: (payload) =>
          resealInstallConfigSecrets({ installId, config: payload.config }).pipe(
            Effect.map(
              Option.map((config) => ({ ...payload, config }) satisfies ReintersectAppJsonObject),
            ),
          ),
      },
    );
  },
);
