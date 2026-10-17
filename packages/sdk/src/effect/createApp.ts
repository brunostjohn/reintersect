import type { Schema } from "effect";
import type { AppHostingOptions } from "#app/app";
import type { AnyApp, App, AppIconFile } from "#app/appTypes";
import type { NoEnv } from "#app/needsTypes";
import type {
  AppConfigOf,
  CheckEffectEnv,
  ConfigSchemaOption,
  EffectEnvOf,
  EffectEnvRecord,
} from "./types";
import { createReintersectApp as createStandardApp } from "#app/app";
import { effectEnvSpec } from "./needs";
import { optionalDecodingSchema } from "./schema";

interface EffectAppBaseOptions<Name, E, ConfigSchema> {
  readonly name: Name;
  readonly slug?: string;
  readonly description?: string;
  readonly icon?: AppIconFile;
  readonly egress?: ReadonlyArray<string>;
  readonly domains?: ReadonlyArray<string>;
  readonly env?: E & CheckEffectEnv<E>;
  readonly installConfig?: ConfigSchema;
}

export type CreateEffectAppOptions<Name, E, ConfigSchema> = EffectAppBaseOptions<
  Name,
  E,
  ConfigSchema
> &
  AppHostingOptions;

interface RuntimeEffectAppOptions {
  readonly name: string;
  readonly env?: EffectEnvRecord;
  readonly installConfig?: Schema.Schema.AnyNoContext;
}

type StandardCreateApp = (options: object) => AnyApp;

export function createReintersectApp<
  const Name extends string,
  const E extends EffectEnvRecord = NoEnv,
  ConfigSchema extends ConfigSchemaOption = undefined,
>(
  options: CreateEffectAppOptions<Name, E, ConfigSchema>,
): App<
  Name,
  never,
  never,
  never,
  never,
  never,
  never,
  EffectEnvOf<E>,
  AppConfigOf<ConfigSchema>,
  "effect"
>;
export function createReintersectApp(options: RuntimeEffectAppOptions): object {
  const create = createStandardApp as StandardCreateApp;

  return create({
    ...options,
    family: "effect",
    env: effectEnvSpec(options.env, `App "${options.name}"`),
    installConfig: optionalDecodingSchema(options.installConfig),
  });
}
