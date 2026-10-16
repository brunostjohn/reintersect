import type { InputOf, OutputOf, ReintersectSchema } from "./schemaTypes";
import type { StandardSchemaV1 } from "./standardSchema";

export interface Secret {
  readonly "~reintersect/secret": true;
  readonly reveal: () => string;
}

export interface SecretSpec {
  readonly "~kind": "secret";
  readonly description?: string;
}

type EnvValue<S> = S extends SecretSpec ? Secret : OutputOf<S>;

export type EnvOf<E> = { readonly [K in keyof E]: EnvValue<E[K]> };

export interface EnvSchemaError<Message extends string> {
  readonly "~reintersect.envError": Message;
}

type EntryProblem<K extends string, S> = S extends SecretSpec
  ? never
  : S extends StandardSchemaV1
    ? unknown extends InputOf<S>
      ? never
      : InputOf<S> extends string | undefined
        ? never
        : `env.${K} arrives as a string: use a string schema such as z.coerce.number() or type("string.numeric.parse")`
    : `env.${K} must be secret() or a Standard Schema`;

export type CheckEnv<E> = {
  readonly [K in keyof E as [EntryProblem<K & string, E[K]>] extends [never]
    ? never
    : K]: EnvSchemaError<EntryProblem<K & string, E[K]>>;
};

export interface ConfigNotDeclared<Message extends string> {
  readonly "~reintersect.configNotDeclared": Message;
}

export type ConfigOf<C> = [C] extends [undefined]
  ? ConfigNotDeclared<"Declare config: type({ ... }) on this piece to read install config">
  : OutputOf<C>;

export type ConfigNeed<C> = [C] extends [undefined] ? never : OutputOf<C>;

export type EnvProblem<AppEnv, Need> = Need extends unknown
  ? {
      [K in keyof Need]-?: K extends keyof AppEnv
        ? [AppEnv[K]] extends [Need[K]]
          ? never
          : `env.${K & string} has a different type in the app's env than this piece expects`
        : `This piece reads env.${K & string}, which the app's env does not declare`;
    }[keyof Need]
  : never;

export type ConfigProblem<AppConfig, Need> = Need extends unknown
  ? [AppConfig] extends [undefined]
    ? "This piece reads install config, but the app declares no installConfig"
    : {
        [K in keyof Need]-?: K extends keyof AppConfig
          ? [AppConfig[K]] extends [Need[K]]
            ? never
            : `config.${K & string} has a different type in the app's installConfig than this piece expects`
          : `This piece reads config.${K & string}, which the app's installConfig does not declare`;
      }[keyof Need]
  : never;

export type LogValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | ReadonlyArray<LogValue>
  | { readonly [key: string]: LogValue };

export interface LogFields {
  readonly [key: string]: LogValue;
}

export type EnvRecord = Readonly<Record<string, unknown>>;

export type EnvSpecRecord = Readonly<Record<string, SecretSpec | ReintersectSchema>>;

export type NoEnv = Record<never, never>;
