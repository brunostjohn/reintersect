import type { InspectedApp } from "./appModule";
import type { DevSession } from "./devSession";
import type { LocalRequest, LocalResponse } from "./localApp";
import type { LocalServer } from "./nodePlatform";
import type { CliProject } from "./project";
import type { WorkerApp } from "./workerRuntime";
import { HttpClient, HttpClientRequest, Path } from "@effect/platform";
import {
  REINTERSECT_APP_HOSTED_ENV,
  REINTERSECT_APP_HOSTED_ENV_VALUE,
} from "@reintersect/api/apps/runtime";
import { Effect, Option, Redacted, Ref, Scope, ScopedRef } from "effect";
import { CLIENT_ID_VARIABLE } from "#app/installSession";
import { SIGNING_SECRET_VARIABLE } from "#app/needs";
import { Bundler } from "./bundler";
import { BASE_URL_VARIABLE, REINTERSECT_COMPATIBILITY_DATE } from "./constants";
import { makeDevGateway } from "./devGateway";
import { workerdEntry } from "./entries";
import { CliLocalAppError } from "./errors";
import { NodePlatform } from "./nodePlatform";
import { WorkerRuntime } from "./workerRuntime";

export interface DevRuntimeOptions {
  readonly project: CliProject;
  readonly devVars: Readonly<Record<string, string>>;
  readonly port: number;
  readonly baseUrl: string;
  readonly onServer: (origin: string) => Effect.Effect<void>;
  readonly onNotice: (text: string) => Effect.Effect<void>;
}

type ActiveRuntime =
  | { readonly _tag: "worker"; readonly app: WorkerApp }
  | { readonly _tag: "node"; readonly server: ScopedRef.ScopedRef<LocalServer> };

const WORKER_FILE = "worker.mjs";

const notStarted = () => new CliLocalAppError({ detail: "The local app hasn't started yet." });

const portOf = (origin: string) => Number(new URL(origin).port);

const clampedDateNotice = (local: string) =>
  `Your local Workers runtime supports dates up to ${local}, so dev runs with that date. Reintersect runs your app with ${REINTERSECT_COMPATIBILITY_DATE}.`;

export const makeDevRuntime = Effect.fn("cli.dev.runtime")(function* (options: DevRuntimeOptions) {
  const bundler = yield* Bundler;
  const workers = yield* WorkerRuntime;
  const platform = yield* NodePlatform;
  const http = yield* HttpClient.HttpClient;
  const path = yield* Path.Path;

  const scope = yield* Effect.scope;
  const active = yield* Ref.make(Option.none<ActiveRuntime>());

  const gateway = yield* makeDevGateway(options.baseUrl);
  const workerFile = path.join(options.project.devDirectory, WORKER_FILE);
  const bindingsOf = (session: DevSession) => ({
    ...options.devVars,
    [SIGNING_SECRET_VARIABLE]: Redacted.value(session.signingSecret),
    [CLIENT_ID_VARIABLE]: session.clientId,
    [BASE_URL_VARIABLE]: options.baseUrl,
  });
  const applyWorker = Effect.fn("cli.dev.applyWorker")(function* (
    current: Option.Option<ActiveRuntime>,
    app: InspectedApp,
    session: DevSession,
  ) {
    yield* bundler.build({
      entrySource: workerdEntry(options.project.entry),
      resolveDir: options.project.root,
      outfile: workerFile,
      target: "workerd",
      minify: false,
    });
    yield* gateway.allow(app.manifest.egressHosts);

    const script = {
      scriptPath: workerFile,
      bindings: {
        ...bindingsOf(session),
        [REINTERSECT_APP_HOSTED_ENV]: REINTERSECT_APP_HOSTED_ENV_VALUE,
      },
      outbound: gateway.outbound,
    };

    if (Option.isSome(current) && current.value._tag === "worker") {
      return yield* current.value.app.reload(script);
    }

    const worker = yield* workers.start(script).pipe(Scope.extend(scope));

    yield* Ref.set(active, Option.some({ _tag: "worker", app: worker }));
    yield* Effect.when(
      options.onNotice(clampedDateNotice(worker.compatibilityDate)),
      () => worker.compatibilityDate !== REINTERSECT_COMPATIBILITY_DATE,
    );
  });
  const applyNode = Effect.fn("cli.dev.applyNode")(function* (
    current: Option.Option<ActiveRuntime>,
    app: InspectedApp,
    session: DevSession,
  ) {
    const handler = app.createHandler(bindingsOf(session));

    if (Option.isSome(current) && current.value._tag === "node") {
      const { server } = current.value;
      const { origin } = yield* ScopedRef.get(server);

      return yield* ScopedRef.set(server, platform.serve({ port: portOf(origin), handler }));
    }

    const server = yield* ScopedRef.fromAcquire(
      platform.serve({ port: options.port, handler }),
    ).pipe(Scope.extend(scope));
    const { origin } = yield* ScopedRef.get(server);

    yield* Ref.set(active, Option.some({ _tag: "node", server }));
    yield* options.onServer(origin);
  });

  return {
    apply: Effect.fn("cli.dev.apply")(function* (app: InspectedApp, session: DevSession) {
      const current = yield* Ref.get(active);

      yield* Effect.if(app.manifest.hosting === "reintersect", {
        onTrue: () => applyWorker(current, app, session),
        onFalse: () => applyNode(current, app, session),
      });
    }),
    replay: (request: LocalRequest) =>
      Effect.gen(function* () {
        const current = yield* Ref.get(active);

        if (Option.isNone(current)) return yield* notStarted();
        if (current.value._tag === "worker") {
          yield* gateway.remember(request.body);
          return yield* current.value.app.dispatch(request);
        }

        const { origin } = yield* ScopedRef.get(current.value.server);
        const response = yield* http
          .execute(
            HttpClientRequest.post(`${origin}${request.path}`).pipe(
              HttpClientRequest.bodyText(
                request.body,
                request.headers["content-type"] ?? "application/json",
              ),
              HttpClientRequest.setHeaders(request.headers),
            ),
          )
          .pipe(Effect.mapError((error) => new CliLocalAppError({ detail: error.message })));
        const body = yield* response.text.pipe(
          Effect.mapError((error) => new CliLocalAppError({ detail: error.message })),
        );

        return { status: response.status, headers: response.headers, body } satisfies LocalResponse;
      }),
  };
});
