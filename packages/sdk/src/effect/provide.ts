import type { AnyApp, App } from "#app/appTypes";
import { Layer } from "effect";
import { makeApp } from "#app/app";

export type ProvidedApp<Ap, ROut, RIn> =
  Ap extends App<
    infer Name,
    infer Ids,
    infer Provides,
    infer Requires,
    infer Scopes,
    infer Blocks,
    infer Services,
    infer Env,
    infer Config,
    infer Family
  >
    ? App<
        Name,
        Ids,
        Provides,
        Requires,
        Scopes,
        Blocks,
        Exclude<Services, ROut> | RIn,
        Env,
        Config,
        Family
      >
    : never;

export function provide<Ap extends AnyApp, ROut, E, RIn>(
  app: Ap,
  layer: Layer.Layer<ROut, E, RIn>,
): ProvidedApp<Ap, ROut, RIn>;
export function provide(app: AnyApp, layer: Layer.Layer<unknown, unknown, unknown>): object {
  const spec = app["~spec"];
  const services = layer as Layer.Layer<unknown, unknown>;

  return makeApp({
    ...spec,
    services: spec.services === undefined ? services : Layer.provideMerge(spec.services, services),
  });
}
