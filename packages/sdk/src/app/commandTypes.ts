import type {
  ReintersectAppCommandOptionValueSchema,
  ReintersectAppManifestCommandOptionSchema,
} from "@reintersect/api/apps";
import type { Schema } from "effect";
import type { BlocksOf } from "./blockBase";
import type { DeliveryActor, Scope } from "./catalogTypes";
import type { ScopedClient } from "./clientTypes";
import type { Defer, InvocationRef, InvocationSurface } from "./invocationTypes";
import type { InputOf, OutputOf, ReintersectSchema } from "./schemaTypes";
import type { CommandSpec } from "./specTypes";
import type { StandardSchemaV1 } from "./standardSchema";

type OptionValueWire = Schema.Schema.Type<typeof ReintersectAppCommandOptionValueSchema>;

export type CommandMemberValue = Extract<OptionValueWire, { readonly kind: "member" }>;

export type CommandCircleValue = Extract<OptionValueWire, { readonly kind: "circle" }>;

export type CommandAppObjectValue = Extract<OptionValueWire, { readonly kind: "appObject" }>;

export type CommandOptionValue = OptionValueWire;

export type ManifestCommandOption = typeof ReintersectAppManifestCommandOptionSchema.Type;

export type CommandOptionSchemas = Readonly<Record<string, ReintersectSchema>>;

export type CommandOptions = ReintersectSchema | CommandOptionSchemas;

export type NoCommandOptions = Readonly<Record<never, never>>;

type OptionalKeys<O> = {
  readonly [K in keyof O]: undefined extends InputOf<O[K]> ? K : never;
}[keyof O];

type RecordValues<O> = {
  readonly [K in Exclude<keyof O, OptionalKeys<O>>]: OutputOf<O[K]>;
} & {
  readonly [K in OptionalKeys<O>]?: Exclude<OutputOf<O[K]>, undefined>;
};

export type CommandOptionsOf<O> = [O] extends [CommandOptions]
  ? O extends StandardSchemaV1
    ? OutputOf<O>
    : RecordValues<O>
  : NoCommandOptions;

export interface CommandContext<O, Sc extends Scope, BR, Env, Config> {
  readonly command: string;
  readonly options: O;
  readonly surface: InvocationSurface;
  readonly invocation: InvocationRef;
  readonly defer: Defer;
  readonly actor: DeliveryActor | undefined;
  readonly reintersect: ScopedClient<Sc, BlocksOf<BR>>;
  readonly env: Env;
  readonly config: Config;
  readonly waitUntil: (task: PromiseLike<unknown>) => void;
}

export interface CommandDef<
  Name extends string,
  Sc extends Scope,
  Req extends string,
  EnvNeed,
  ConfigNeeded,
> {
  readonly "~kind": "command";
  readonly name: Name;
  readonly "~id": `command:${Name}`;
  readonly "~provides": never;
  readonly "~requires": Req;
  readonly "~scopes": Sc;
  readonly "~env": EnvNeed;
  readonly "~config": ConfigNeeded;
  readonly "~spec": CommandSpec;
}
