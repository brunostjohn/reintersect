import type { BlocksRecord, BlocksRequire } from "./blockBase";
import type { Scope } from "./catalogTypes";
import type { CheckEnv, EnvOf, EnvRecord, NoEnv } from "./needsTypes";
import type {
  RouteContext,
  RouteDef,
  RouteMethod,
  RouteParams,
  ValidRoutePath,
} from "./routeTypes";
import type { RouteSegment, RouteSpec } from "./specTypes";
import { Array, Match, Option, Predicate } from "effect";
import { assertUnique } from "./names";
import { envSpecOf } from "./needs";
import { isReservedPath } from "./paths";

export interface DefineRouteOptions<M, P extends string, Sc extends Scope, BR, E> {
  readonly method: M;
  readonly path: ValidRoutePath<P>;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly blocks?: BR;
  readonly env?: E & CheckEnv<E>;
  readonly handler: (
    context: RouteContext<RouteParams<P>, Sc, BR, EnvOf<E>>,
  ) => Response | Promise<Response>;
}

interface RuntimeRouteOptions {
  readonly method: string;
  readonly path: string;
  readonly scopes?: ReadonlyArray<Scope>;
  readonly env?: unknown;
  readonly handler: (context: never) => unknown;
}

const ROUTE_METHODS: ReadonlyArray<RouteMethod> = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
];

const INVALID_LITERAL = /[\s?#:*(){}]/u;
const PARAM_SEGMENT = /^:([A-Za-z0-9_]+)$/u;

const segmentOf = (part: string, last: boolean, label: string): RouteSegment => {
  const name = PARAM_SEGMENT.exec(part)?.[1];

  if (name !== undefined) return { kind: "param", name };
  if (part === "*" && last) return { kind: "rest" };
  if (part === "*") throw new TypeError(`${label} may use "*" only as its final segment.`);
  if (part === "" || INVALID_LITERAL.test(part))
    throw new TypeError(`${label} has an invalid segment "${part}".`);

  return { kind: "literal", value: part };
};

const compileRoutePath = (path: string) => {
  const label = `Route path "${path}"`;

  if (!path.startsWith("/")) throw new TypeError(`${label} must start with "/".`);
  if (isReservedPath(path)) {
    throw new TypeError(
      `${label} is reserved: Reintersect delivers to /reintersect and serves MCP at /mcp.`,
    );
  }
  if (path === "/") return [];

  const parts = path.slice(1).split("/");
  const segments = Array.map(parts, (part, index) =>
    segmentOf(part, index === parts.length - 1, label),
  );

  const names = Array.filterMap(segments, (segment) =>
    segment.kind === "param" ? Option.some(segment.name) : Option.none(),
  );

  assertUnique(`parameter in ${label}`, names);
  if (Array.contains(names, "rest") && Array.some(segments, ({ kind }) => kind === "rest")) {
    throw new TypeError(`${label} names a parameter "rest", which its "*" segment already uses.`);
  }
  return segments;
};

export const shapeOf = (segment: RouteSegment) =>
  Match.value(segment).pipe(
    Match.discriminatorsExhaustive("kind")({
      literal: ({ value }) => value,
      param: () => ":param",
      rest: () => "*",
    }),
  );

export const routeKey = (route: Pick<RouteSpec, "method" | "segments">) =>
  `${route.method} /${Array.join(
    Array.map(route.segments, (segment) => shapeOf(segment)),
    "/",
  )}`;

const routeSpecOf = (options: RuntimeRouteOptions): RouteSpec => {
  const label = `Route ${options.method} ${options.path}`;

  if (!Array.contains(ROUTE_METHODS, options.method)) {
    throw new TypeError(
      `${label} uses an unsupported method: use ${Array.join(ROUTE_METHODS, ", ")}.`,
    );
  }
  if (!Predicate.isFunction(options.handler)) throw new TypeError(`${label} needs a handler.`);
  return {
    method: options.method,
    path: options.path,
    segments: compileRoutePath(options.path),
    handle: options.handler,
    scopes: options.scopes ?? [],
    env: envSpecOf(options.env, label),
    config: undefined,
  };
};

export function defineRoute<
  const M extends RouteMethod,
  const P extends string,
  const Sc extends Scope = never,
  const BR extends BlocksRecord = NoEnv,
  const E extends EnvRecord = NoEnv,
>(
  options: DefineRouteOptions<M, P, Sc, BR, E>,
): RouteDef<M, P, `scope:${Sc}` | BlocksRequire<BR>, EnvOf<E>>;
export function defineRoute(options: RuntimeRouteOptions): object {
  const spec = routeSpecOf(options);

  return Object.freeze({
    "~kind": "route",
    method: spec.method,
    path: spec.path,
    "~id": `route:${routeKey(spec)}`,
    "~spec": spec,
  });
}
