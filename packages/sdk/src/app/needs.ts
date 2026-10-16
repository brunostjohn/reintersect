import type { EnvSpecRecord, LogFields, Secret, SecretSpec } from "./needsTypes";
import type { ReintersectSchema } from "./schemaTypes";
import { Config, Effect, Option, Predicate, Record, Redacted, Schema } from "effect";
import { ReintersectAppConfigurationError } from "./errors";
import { validateWith } from "./handlers";
import { requireSchema } from "./schemaRuntime";

const REDACTED_TEXT = "<redacted>";

const SecretSpecSchema = Schema.Struct({ "~kind": Schema.Literal("secret") });

export const isSecretSpec = (value: unknown): value is SecretSpec =>
  Schema.is(SecretSpecSchema)(value);

export const secret = (options: { readonly description?: string } = {}): SecretSpec =>
  Object.freeze({ "~kind": "secret", ...options });

const makeSecret = (value: Redacted.Redacted<string>): Secret =>
  Object.freeze({
    "~reintersect/secret": true as const,
    reveal: () => Redacted.value(value),
    toJSON: () => REDACTED_TEXT,
    toString: () => REDACTED_TEXT,
    [Symbol.for("nodejs.util.inspect.custom")]: () => REDACTED_TEXT,
  });

export const log = {
  info: (message: string, fields: LogFields = {}) =>
    Effect.runSync(Effect.logInfo(message).pipe(Effect.annotateLogs(fields))),
  error: (message: string, fields: LogFields = {}) =>
    Effect.runSync(Effect.logError(message).pipe(Effect.annotateLogs(fields))),
};

const missingVariable = (variable: string) =>
  new ReintersectAppConfigurationError({
    message: `The environment variable ${variable} is not set.`,
    variable,
  });

const resolveSecret = (key: string) =>
  Config.redacted(key).pipe(
    Effect.map(makeSecret),
    Effect.catchTag("ConfigError", () => Effect.fail(missingVariable(key))),
  );

const resolveValue = (key: string, schema: ReintersectSchema) =>
  Config.option(Config.string(key)).pipe(
    Effect.catchTag("ConfigError", () => Effect.succeed(Option.none<string>())),
    Effect.flatMap((value) => validateWith(schema, Option.getOrUndefined(value), "env")),
  );

export const envSpecOf = (env: unknown, label: string): EnvSpecRecord =>
  Record.map(Predicate.isRecord(env) ? env : {}, (spec, key) =>
    isSecretSpec(spec) ? spec : requireSchema(spec, `${label} env.${key}`),
  );

export const resolveEnv = Effect.fn("ReintersectApp.resolveEnv")((env: EnvSpecRecord) =>
  Effect.all(
    Record.map(env, (spec, key) =>
      isSecretSpec(spec) ? resolveSecret(key) : resolveValue(key, spec),
    ),
  ),
);

export const SIGNING_SECRET_VARIABLE = "REINTERSECT_APP_SIGNING_SECRET";

export const signingSecret = Config.string(SIGNING_SECRET_VARIABLE).pipe(
  Effect.catchTag("ConfigError", () => Effect.fail(missingVariable(SIGNING_SECRET_VARIABLE))),
);
