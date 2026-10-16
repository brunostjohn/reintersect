import type { AnyBlockDef, BlocksOf } from "./blockBase";
import type { Scope } from "./catalogTypes";
import type { ScopedClient } from "./clientTypes";
import type { IsIdentifier } from "./patternTypes";
import type { RouteSpec } from "./specTypes";

export type RouteMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";

type ReservedPath = "/reintersect" | "/mcp";

type LiteralSegmentError<S extends string> = S extends ""
  ? "Route paths have no empty segments or trailing slash"
  : S extends `${string}${"?" | "#"}${string}`
    ? "Route paths match the path only: drop the query (?) or hash (#)"
    : S extends `${string}${"(" | ")" | "{" | "}" | " "}${string}`
      ? `Segment "${S}" may not contain regex groups, braces or spaces`
      : S extends `${string}${":" | "*"}${string}`
        ? `Parameters and "*" must occupy a whole path segment (found "${S}")`
        : never;

type SegmentError<S extends string, Last extends boolean> = S extends `:${infer Name}`
  ? IsIdentifier<Name> extends true
    ? never
    : `Parameter name "${Name}" must use only letters, digits and _`
  : S extends "*"
    ? Last extends true
      ? never
      : `"*" is only allowed as the final path segment`
    : LiteralSegmentError<S>;

type SegmentsError<P extends string> = P extends `${infer Segment}/${infer Rest}`
  ? [SegmentError<Segment, false>] extends [never]
    ? SegmentsError<Rest>
    : SegmentError<Segment, false>
  : SegmentError<P, true>;

type RestNameError<P extends string> = P extends `${string}/:rest/${string}/*` | `${string}/:rest/*`
  ? `"${P}" names a parameter "rest", which its "*" segment already uses`
  : never;

export type RoutePathError<P extends string> = string extends P
  ? "Route paths must be string literals so Reintersect can match them statically"
  : P extends ReservedPath | `${ReservedPath}/${string}`
    ? `"${P}" is reserved: Reintersect delivers to /reintersect and serves your MCP server at /mcp`
    : P extends "/"
      ? never
      : P extends `/${infer Rest}`
        ? [SegmentsError<Rest>] extends [never]
          ? RestNameError<P>
          : SegmentsError<Rest>
        : `Route paths start with "/" (found "${P}")`;

type ShapeSegment<S extends string> = S extends `:${string}` ? ":param" : S;

type ShapeSegments<P extends string> = P extends `${infer Segment}/${infer Rest}`
  ? `${ShapeSegment<Segment>}/${ShapeSegments<Rest>}`
  : ShapeSegment<P>;

export type RouteShape<P extends string> = P extends `/${infer Rest}`
  ? `/${ShapeSegments<Rest>}`
  : P;

export type ValidRoutePath<P extends string> = [RoutePathError<P>] extends [never]
  ? P
  : RoutePathError<P>;

type SegmentParams<S extends string> = S extends `:${infer Name}`
  ? { readonly [K in Name]: string }
  : S extends "*"
    ? { readonly rest: string }
    : unknown;

type PathParams<P extends string, Acc = unknown> = P extends `${infer Segment}/${infer Rest}`
  ? PathParams<Rest, Acc & SegmentParams<Segment>>
  : Acc & SegmentParams<P>;

type Simplify<T> = { readonly [K in keyof T]: T[K] };

export type RouteParams<P extends string> = P extends `/${infer Rest}`
  ? Simplify<PathParams<Rest>>
  : Record<never, never>;

export interface RouteClient<Sc extends Scope, Blocks extends AnyBlockDef> {
  readonly forInstall: (installId: string) => ScopedClient<Sc, Blocks>;
}

export interface RouteContext<Params, Sc extends Scope, BR, Env> {
  readonly request: Request;
  readonly url: URL;
  readonly params: Params;
  readonly env: Env;
  readonly reintersect: RouteClient<Sc, BlocksOf<BR>>;
  readonly waitUntil: (task: PromiseLike<unknown>) => void;
}

export interface AnyRouteDef {
  readonly "~kind": "route";
  readonly method: RouteMethod;
  readonly path: string;
  readonly "~id": string;
  readonly "~provides": string;
  readonly "~requires": string;
  readonly "~scopes": Scope;
  readonly "~env": unknown;
  readonly "~config": unknown;
  readonly "~spec": RouteSpec;
}

export interface RouteDef<M extends RouteMethod, P extends string, Req extends string, EnvNeed>
  extends AnyRouteDef {
  readonly method: M;
  readonly path: P;
  readonly "~id": `route:${M} ${RouteShape<P>}`;
  readonly "~provides": never;
  readonly "~requires": Req;
  readonly "~scopes": never;
  readonly "~env": EnvNeed;
  readonly "~config": never;
}

export interface RoutesWidenNothing<Scopes extends string> {
  readonly "~reintersect.routeScopes": `Routes never widen the app's scopes, and no other piece declares: ${Scopes}`;
}
