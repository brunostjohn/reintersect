import type { InstallTokens } from "./installTokens";
import type { AppSpec, RouteSegment, RouteSpec, WaitUntil } from "./specTypes";
import { Array, Effect, Option, Order, Record } from "effect";
import { ReintersectAppHandlerFailedError } from "./errors";
import { HandlerClients } from "./handlerClient";
import { invokeHandler } from "./handlers";
import { apiBaseUrl, installAuthSource, installSessions } from "./installSession";
import { resolveEnv } from "./needs";

type Params = Readonly<Record<string, string>>;

interface RouteCandidate {
  readonly route: RouteSpec;
  readonly params: Params;
}

interface RunRouteOptions extends RouteCandidate {
  readonly app: AppSpec;
  readonly installTokens: InstallTokens;
  readonly request: Request;
  readonly url: URL;
  readonly waitUntil: WaitUntil;
}

const SEGMENT_RANK = { literal: "0", param: "1", rest: "2" } as const;

const decodePart = Option.liftThrowable(decodeURIComponent);

const nonEmpty = (part: string | undefined) =>
  Option.filter(Option.fromNullable(part), (value) => value.length > 0);

const matchSegments = (
  segments: ReadonlyArray<RouteSegment>,
  parts: ReadonlyArray<string>,
  params: Params,
): Option.Option<Params> => {
  const [segment, ...restSegments] = segments;
  const [part, ...restParts] = parts;

  if (segment === undefined) return parts.length === 0 ? Option.some(params) : Option.none();
  if (segment.kind === "rest") {
    return Option.flatMap(nonEmpty(Array.join(parts, "/")), (rest) =>
      Option.map(decodePart(rest), (value) => ({ ...params, rest: value })),
    );
  }
  if (segment.kind === "literal") {
    return Option.exists(decodePart(part ?? ""), (value) => value === segment.value)
      ? matchSegments(restSegments, restParts, params)
      : Option.none();
  }

  return Option.flatMap(Option.flatMap(nonEmpty(part), decodePart), (value) =>
    matchSegments(restSegments, restParts, { ...params, [segment.name]: value }),
  );
};

const specificity = Order.mapInput(Order.string, ({ route }: RouteCandidate) =>
  Array.join(
    Array.map(route.segments, ({ kind }) => SEGMENT_RANK[kind]),
    "",
  ),
);

export const routeCandidates = (routes: ReadonlyArray<RouteSpec>, path: string) => {
  const parts = path === "/" ? [] : path.slice(1).split("/");

  return Array.sort(
    Array.filterMap(routes, (route) =>
      Option.map(matchSegments(route.segments, parts, {}), (params) => ({ route, params })),
    ),
    specificity,
  );
};

export const methodNotAllowed = (candidates: ReadonlyArray<RouteCandidate>) =>
  new Response(
    JSON.stringify({
      error: { code: "method_not_allowed", message: "This route does not accept that method." },
    }),
    {
      status: 405,
      headers: {
        "content-type": "application/json; charset=utf-8",
        allow: Array.join(Array.dedupe(Array.map(candidates, ({ route }) => route.method)), ", "),
      },
    },
  );

export const runRoute = Effect.fn("ReintersectApp.route")(function* (options: RunRouteOptions) {
  const clients = yield* HandlerClients;

  const { app, route } = options;
  const label = `Route ${route.method} ${route.path}`;
  const sessionFor = installSessions({
    source: yield* installAuthSource(Option.none()),
    tokens: options.installTokens,
    baseUrl: yield* apiBaseUrl,
  });
  const env = yield* resolveEnv(
    Record.filter(app.options.env, (_, key) => Object.hasOwn(route.env, key)),
  );

  yield* Effect.annotateCurrentSpan({ "app.route": `${route.method} ${route.path}` });

  const result = yield* invokeHandler(label, () =>
    route.handle({
      "~sessionFor": sessionFor,
      request: options.request,
      url: options.url,
      params: options.params,
      env,
      waitUntil: options.waitUntil,
      reintersect: { forInstall: (installId) => clients.promise(sessionFor(installId)) },
    }),
  );

  if (result instanceof Response) return result;

  return yield* new ReintersectAppHandlerFailedError({
    message: `${label} did not return a Response.`,
    handler: label,
  });
});
