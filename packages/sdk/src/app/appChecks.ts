import type { McpAuth } from "#mcp/types";
import type { AnyApp } from "./appTypes";
import type { Scope } from "./catalogTypes";
import type { ConfigProblem, EnvProblem } from "./needsTypes";
import type { RoutesWidenNothing } from "./routeTypes";

export type AppFamily = "async" | "effect";

export interface AppFamilyMismatch<Family extends AppFamily> {
  readonly "~reintersect.family": Family extends "effect"
    ? "This app comes from @reintersect/sdk/effect/app: define its pieces with @reintersect/sdk/effect/app too"
    : "This app comes from @reintersect/sdk/app: define its pieces with @reintersect/sdk/app too";
}

export interface McpAlreadyAdded {
  readonly "~reintersect.mcp": "This app already serves an MCP server at /mcp";
}

export interface AddMcpOptions {
  readonly auth: McpAuth;
  readonly appId?: string;
}

export interface AppDuplicate<Id extends string> {
  readonly "~reintersect.duplicate": `${Id} is already part of this app: block types, reference kinds, message actions and commands must be unique`;
}

export interface BlockNotRendered<Type extends string> {
  readonly "~reintersect.notRendered": `Block "${Type}" has no view: call .render() before adding it`;
}

export interface AppMissingRequirements<Pieces extends string> {
  readonly "~reintersect.missing": `This app uses pieces it does not include. Add them first: ${Pieces}`;
}

export interface AppMissingServices<Services> {
  readonly "~reintersect.missingServices": Services;
}

export interface PieceEnvMismatch<Message extends string> {
  readonly "~reintersect.env": Message;
}

export interface PieceConfigMismatch<Message extends string> {
  readonly "~reintersect.config": Message;
}

interface Needs {
  readonly "~env": unknown;
  readonly "~config": unknown;
}

interface Piece extends Needs {
  readonly "~id": string;
}

export type AdmitNeeds<P extends Needs, Env, Config> = [EnvProblem<Env, P["~env"]>] extends [never]
  ? [ConfigProblem<Config, P["~config"]>] extends [never]
    ? P
    : PieceConfigMismatch<ConfigProblem<Config, P["~config"]>>
  : PieceEnvMismatch<EnvProblem<Env, P["~env"]>>;

type FamilyOf<P> = P extends { readonly "~family": "effect" } ? "effect" : "async";

type AdmitPiece<P extends Piece, Ids extends string, Env, Config> = [P["~id"]] extends [never]
  ? AdmitNeeds<P, Env, Config>
  : P["~id"] extends Ids
    ? AppDuplicate<P["~id"]>
    : AdmitNeeds<P, Env, Config>;

export type Admit<P extends Piece, Ids extends string, Env, Config, Family extends AppFamily> = [
  FamilyOf<P>,
] extends [Family]
  ? AdmitPiece<P, Ids, Env, Config>
  : AppFamilyMismatch<Family>;

export type ServicesOf<P> = P extends { readonly "~services": infer S } ? S : never;

type ScopeRequirement = `scope:${string}`;

export type Missing<Ids extends string, Provides extends string, Requires extends string> = Exclude<
  Requires,
  Ids | Provides | ScopeRequirement
>;

type ScopeOf<R> = R extends `scope:${infer S}` ? S : never;

export type UndeclaredScopes<Requires extends string, Scopes extends Scope> = ScopeOf<
  Exclude<Requires, `scope:${Scopes}`>
>;

export type Ready<
  Ids extends string,
  Provides extends string,
  Requires extends string,
  Scopes extends Scope,
  Services,
  Result,
> = [Missing<Ids, Provides, Requires>] extends [never]
  ? [UndeclaredScopes<Requires, Scopes>] extends [never]
    ? [Services] extends [never]
      ? Result
      : AppMissingServices<Services>
    : RoutesWidenNothing<UndeclaredScopes<Requires, Scopes>>
  : AppMissingRequirements<Missing<Ids, Provides, Requires>>;

export type ReadyApp<A extends AnyApp> = Ready<
  A["~ids"],
  A["~provides"],
  A["~requires"],
  A["~scopes"],
  A["~services"],
  A
>;

export type RoutableApp<A extends AnyApp> = Ready<
  A["~ids"],
  A["~provides"],
  A["~requires"],
  A["~scopes"],
  never,
  A
>;
