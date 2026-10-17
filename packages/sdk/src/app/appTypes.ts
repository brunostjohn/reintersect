import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { McpHandler } from "#mcp/types";
import type {
  AddMcpOptions,
  Admit,
  AppFamily,
  BlockNotRendered,
  McpAlreadyAdded,
  Ready,
  ServicesOf,
} from "./appChecks";
import type { AnyBlockDef } from "./blockBase";
import type { EventName, Scope } from "./catalogTypes";
import type { ScopedClient } from "./clientTypes";
import type { CommandDef } from "./commandTypes";
import type { EventDef, MessageActionDef } from "./pieceTypes";
import type { AnyReferenceDef } from "./referenceTypes";
import type { AnyRouteDef } from "./routeTypes";
import type { AppSpec } from "./specTypes";

type AppIconExtension = "png" | "jpg" | "jpeg" | "gif" | "webp" | "avif";

export type AppIconFile = `${string}.${AppIconExtension | Uppercase<AppIconExtension>}`;

export type FetchHandler = (request: Request, env?: unknown, ctx?: unknown) => Promise<Response>;

export type AppFetch<
  Ids extends string,
  Provides extends string,
  Requires extends string,
  Scopes extends Scope,
  Services,
> = Ready<Ids, Provides, Requires, Scopes, Services, FetchHandler>;

export interface App<
  Name extends string,
  Ids extends string,
  Provides extends string,
  Requires extends string,
  Scopes extends Scope,
  Blocks extends AnyBlockDef,
  Services,
  Env,
  Config,
  Family extends AppFamily = "async",
> {
  readonly name: Name;
  readonly "~family": Family;
  readonly "~ids": Ids;
  readonly "~provides": Provides;
  readonly "~requires": Requires;
  readonly "~scopes": Scopes;
  readonly "~blocks": Blocks;
  readonly "~services": Services;
  readonly "~env": Env;
  readonly "~config": Config;
  readonly "~spec": AppSpec;
  readonly fetch: AppFetch<Ids, Provides, Requires, Scopes, Services>;
  readonly addBlock: <B extends AnyBlockDef>(
    block: B["~rendered"] extends true
      ? Admit<B, Ids, Env, Config, Family>
      : BlockNotRendered<B["type"]>,
  ) => App<
    Name,
    Ids | B["~id"],
    Provides | B["~provides"],
    Requires | B["~requires"],
    Scopes | B["~scopes"],
    Blocks | B,
    Services | B["~services"],
    Env,
    Config,
    Family
  >;
  readonly addReference: <R extends AnyReferenceDef>(
    reference: Admit<R, Ids, Env, Config, Family>,
  ) => App<
    Name,
    Ids | R["~id"],
    Provides,
    Requires | R["~requires"],
    Scopes | R["~scopes"],
    Blocks,
    Services | ServicesOf<R>,
    Env,
    Config,
    Family
  >;
  readonly addEvent: <E extends EventDef<EventName, Scope, string, unknown, unknown>>(
    event: Admit<E, Ids, Env, Config, Family>,
  ) => App<
    Name,
    Ids,
    Provides,
    Requires | E["~requires"],
    Scopes | E["~scopes"],
    Blocks,
    Services | ServicesOf<E>,
    Env,
    Config,
    Family
  >;
  readonly addMessageAction: <
    M extends MessageActionDef<string, Scope, string, string, unknown, unknown>,
  >(
    messageAction: Admit<M, Ids, Env, Config, Family>,
  ) => App<
    Name,
    Ids | M["~id"],
    Provides | M["~provides"],
    Requires | M["~requires"],
    Scopes | M["~scopes"],
    Blocks,
    Services | ServicesOf<M>,
    Env,
    Config,
    Family
  >;
  readonly addCommand: <C extends CommandDef<string, Scope, string, unknown, unknown>>(
    command: Admit<C, Ids, Env, Config, Family>,
  ) => App<
    Name,
    Ids | C["~id"],
    Provides,
    Requires | C["~requires"],
    Scopes | C["~scopes"],
    Blocks,
    Services | ServicesOf<C>,
    Env,
    Config,
    Family
  >;
  readonly addRoute: <R extends AnyRouteDef>(
    route: Admit<R, Ids, Env, Config, Family>,
  ) => App<
    Name,
    Ids | R["~id"],
    Provides,
    Requires | R["~requires"],
    Scopes,
    Blocks,
    Services | ServicesOf<R>,
    Env,
    Config,
    Family
  >;
  readonly addMcp: (
    handler: [Extract<Ids, "mcp">] extends [never] ? McpHandler : McpAlreadyAdded,
    options: AddMcpOptions,
  ) => App<Name, Ids | "mcp", Provides, Requires, Scopes, Blocks, Services, Env, Config, Family>;
}

export interface AnyApp {
  readonly name: string;
  readonly "~family": AppFamily;
  readonly "~ids": string;
  readonly "~provides": string;
  readonly "~requires": string;
  readonly "~scopes": Scope;
  readonly "~blocks": AnyBlockDef;
  readonly "~services": unknown;
  readonly "~env": unknown;
  readonly "~config": unknown;
  readonly "~spec": AppSpec;
}

export interface ManifestEnvEntry<Key extends string> {
  readonly key: Key;
  readonly secret: boolean;
  readonly required: boolean;
}

export type Manifest<A extends AnyApp> = Omit<ReintersectAppManifest, "name" | "scopes" | "env"> & {
  readonly name: A["name"];
  readonly scopes: ReadonlyArray<A["~scopes"]>;
  readonly env: ReadonlyArray<ManifestEnvEntry<keyof A["~env"] & string>>;
};

export type ClientOf<A extends AnyApp> = ScopedClient<A["~scopes"], A["~blocks"]>;
