import type { RouteUnavailableError } from "./errors.ts";
import type { ProviderRoute, RoutedValue, RouteRole, ShadowOutcome, TaskRoute } from "./types.ts";
import { Array, Cause, Effect, Option } from "effect";
import { isRouteUnavailable } from "./errors.ts";

export type ProviderCall<A, E, R> = (
  route: ProviderRoute,
  role: RouteRole,
) => Effect.Effect<A, E | RouteUnavailableError, R>;

const sameRoute = (left: ProviderRoute, right: ProviderRoute) =>
  left.provider === right.provider && left.model === right.model;

const fallbackChain = (route: TaskRoute) =>
  Array.dedupeWith(
    Array.prepend([...Option.toArray(route.shadow), route.fallback], route.primary),
    sameRoute,
  );

interface AttemptOptions<A, E, R> {
  readonly call: ProviderCall<A, E, R>;
  readonly routes: Array.NonEmptyReadonlyArray<ProviderRoute>;
  readonly unavailable: Option.Option<ProviderRoute>;
}

const attempt = <A, E, R>({
  call,
  routes,
  unavailable,
}: AttemptOptions<A, E, R>): Effect.Effect<RoutedValue<A>, E | RouteUnavailableError, R> => {
  const [route, ...rest] = routes;

  return call(route, "primary").pipe(
    Effect.map((value) => ({ value, route, unavailable })),
    Effect.catchIf(isRouteUnavailable, (error) =>
      Array.match(rest, {
        onEmpty: () => Effect.fail(error),
        onNonEmpty: (next) =>
          Effect.logWarning("A structuring provider is unavailable; using the next route", {
            provider: route.provider,
            task: error.task,
          }).pipe(
            Effect.andThen(
              attempt({
                call,
                routes: next,
                unavailable: Option.orElse(unavailable, () => Option.some(route)),
              }),
            ),
          ),
      }),
    ),
  );
};

export interface CallWithFallbackOptions<A, E, R> {
  readonly route: TaskRoute;
  readonly call: ProviderCall<A, E, R>;
}

export const callWithFallback = <A, E, R>({ route, call }: CallWithFallbackOptions<A, E, R>) =>
  attempt({ call, routes: fallbackChain(route), unavailable: Option.none() });

interface RunShadowOptions<A, E, R> {
  readonly route: ProviderRoute;
  readonly call: ProviderCall<A, E, R>;
}

const runShadow = <A, E, R>({ route, call }: RunShadowOptions<A, E, R>) =>
  call(route, "shadow").pipe(
    Effect.map(
      (value): ShadowOutcome<A> => ({
        _tag: "Served",
        routed: { value, route, unavailable: Option.none() },
      }),
    ),
    Effect.catchIf(isRouteUnavailable, () =>
      Effect.succeed<ShadowOutcome<A>>({ _tag: "Unavailable", route }),
    ),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("A structuring shadow call failed", {
        provider: route.provider,
        cause: Cause.pretty(cause),
      }).pipe(Effect.as<ShadowOutcome<A>>({ _tag: "Failed", route })),
    ),
  );

export const runTaskRoute = <A, E, R>({ route, call }: CallWithFallbackOptions<A, E, R>) =>
  Effect.all(
    {
      primary: callWithFallback({ route, call }),
      shadow: Effect.transposeMapOption(route.shadow, (shadow) =>
        runShadow({ route: shadow, call }),
      ),
    },
    { concurrency: 2 },
  );
