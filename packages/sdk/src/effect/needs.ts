import type { EnvSpecRecord } from "#app/needsTypes";
import { Predicate, Record, Schema } from "effect";
import { isSecretSpec } from "#app/needs";
import { decodingSchema } from "./schema";

export const effectEnvSpec = (env: unknown, label: string): EnvSpecRecord =>
  Record.map(Predicate.isRecord(env) ? env : {}, (spec, key) => {
    if (isSecretSpec(spec)) return spec;
    if (Schema.isSchema(spec)) return decodingSchema(spec as Schema.Schema.AnyNoContext);
    throw new TypeError(`${label} env.${key} must be secret() or an Effect Schema.`);
  });
