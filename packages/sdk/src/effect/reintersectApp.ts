import type { RoutableApp } from "#app/appChecks";
import type { AnyApp } from "#app/appTypes";
import type { AppSpec } from "#app/specTypes";
import { HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import { Array, Effect, type Layer, Option, Stream } from "effect";
import { provideAppServices } from "#app/fetch";
import { makeInstallTokens } from "#app/installTokens";
import { makeDeliveryDedupe } from "#app/lifecycle";
import { DELIVERY_PATH, MCP_PATH, rootOfPath } from "#app/paths";
import { shapeOf } from "#app/route";
import { serveRequest } from "#app/serve";
import { scopedWaitUntil } from "./boundary";

export const DEFAULT_PATH = DELIVERY_PATH;

export interface LayerOptions {
  readonly path?: `/${string}`;
}

type MountPath = `/${string}`;

const BODYLESS_METHODS = ["GET", "HEAD"];

const webRequestOf = (request: HttpServerRequest.HttpServerRequest) => {
  if (request.source instanceof Request) return request.source;

  const url = Option.getOrElse(
    HttpServerRequest.toURL(request),
    () => new URL(request.url, "http://localhost"),
  );
  const headers = new Headers(request.headers);
  const init: RequestInit & { readonly duplex?: "half" } = Array.contains(
    BODYLESS_METHODS,
    request.method,
  )
    ? { method: request.method, headers }
    : {
        method: request.method,
        headers,
        body: Stream.toReadableStream(request.stream),
        duplex: "half",
      };

  return new Request(url, init);
};

const mounted = (root: string, path: string): MountPath => {
  if (path === "/" && root !== "") return root as MountPath;

  return `${root}${path}` as MountPath;
};

const mountPaths = (spec: AppSpec, deliveryPath: MountPath, root: string) =>
  Array.dedupe([
    deliveryPath,
    ...Array.map(spec.routes ?? [], ({ segments }) =>
      mounted(root, `/${Array.join(Array.map(segments, shapeOf), "/")}`),
    ),
    ...(spec.mcp === undefined ? [] : [mounted(root, MCP_PATH), mounted(root, `${MCP_PATH}/*`)]),
  ]);

export function layer<A extends AnyApp>(
  app: RoutableApp<A> & AnyApp,
  options?: LayerOptions,
): Layer.Layer<
  never,
  never,
  HttpLayerRouter.HttpRouter | HttpLayerRouter.Request.From<"Requires", A["~services"]>
>;
export function layer(app: AnyApp, options: LayerOptions = {}) {
  const spec = app["~spec"];
  const deliveryPath = options.path ?? DEFAULT_PATH;
  const root = rootOfPath(deliveryPath);

  return HttpLayerRouter.use((router) =>
    Effect.gen(function* () {
      const dedupe = yield* makeDeliveryDedupe;
      const installTokens = yield* makeInstallTokens;
      const waitUntil = yield* scopedWaitUntil;
      const withServices = yield* provideAppServices(spec);

      yield* Effect.forEach(mountPaths(spec, deliveryPath, root), (path) =>
        router.add("*", path, (request) =>
          serveRequest(
            { app: spec, dedupe, installTokens, root, waitUntil },
            webRequestOf(request),
          ).pipe(withServices, Effect.map(HttpServerResponse.fromWeb)),
        ),
      );
    }),
  );
}
