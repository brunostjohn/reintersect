import type { EgressParams } from "#target";
import type { AppTailProps, LimitedEntrypointOptions } from "#types";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { Effect, Encoding, Layer } from "effect";
import { vi } from "vitest";
import { BackendCallbacks } from "#callbacks";
import { EgressCredentials } from "#egress";
import { InboundTargets } from "#inbound";
import { PreviewLoads } from "#loader";
import { BackendEnv, ExecutionCtx, RuntimeEnv } from "#platform";
import { importHmacKey, signedHeaders } from "#signature";

export const NOW_SECONDS = 1_790_000_000;
export const DISPATCH_KEY = Encoding.encodeBase64(new Uint8Array(32).fill(7));
export const CALLBACK_KEY = Encoding.encodeBase64(new Uint8Array(32).fill(8));
export const BACKEND_URL = "https://api.reintersect.com";
export const DISPATCH_ORIGIN = "https://dispatch.reintersect.app";

export const PUBLISHED_TARGET = {
  v: 1,
  kind: "published",
  appId: "app1",
  installId: "install_1",
  versionId: "version_3",
  script: "app_app1_v3",
  egressHosts: ["api.linear.app", "*.example.com"],
};

export const EGRESS_PARAMS: EgressParams = {
  installId: "install_1",
  appId: "app1",
  versionId: "version_3",
  egressHosts: ["api.linear.app", "*.example.com"],
};

export const targetHeader = (target: unknown) => Encoding.encodeBase64Url(JSON.stringify(target));

interface DispatchRequestOptions {
  readonly url: string;
  readonly target: string;
  readonly method?: string;
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly webhookId?: string;
  readonly timestamp?: string;
}

export const dispatchRequest = Effect.fn("fixtures.dispatchRequest")(function* (
  options: DispatchRequestOptions,
) {
  const key = yield* importHmacKey("APP_DISPATCH_HMAC_KEY", DISPATCH_KEY);

  const url = new URL(options.url);
  const method = options.method ?? "POST";
  const signed = yield* signedHeaders(key, {
    method,
    path: `${url.pathname}${url.search}`,
    webhookId: options.webhookId ?? "msg_2mJ8Zr4Q",
    timestamp: options.timestamp ?? `${NOW_SECONDS}`,
    target: options.target,
  });

  return new Request(url, {
    method,
    headers: { ...options.headers, ...signed },
    body: options.body,
  });
});

export interface BackendCall {
  readonly url: string;
  readonly endpoint: string;
  readonly body: unknown;
  readonly raw: string;
  readonly headers: Readonly<Record<string, string>>;
}

export const fakeBackend = (reply: (endpoint: string, body: unknown) => Response) => {
  const calls: Array<BackendCall> = [];
  const client = HttpClient.make((request) => {
    const raw =
      request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";
    const endpoint = new URL(request.url).pathname.replace("/internal/apps/", "");
    const body: unknown = JSON.parse(raw);

    calls.push({ url: request.url, endpoint, body, raw, headers: request.headers });

    return Effect.succeed(HttpClientResponse.fromWeb(request, reply(endpoint, body)));
  });

  return { calls, layer: Layer.succeed(HttpClient.HttpClient, client) };
};

export interface Invocation {
  readonly script: string;
  readonly options: DynamicDispatchOptions | undefined;
  readonly request: Request;
}

export const fakeNamespace = (
  scripts: Readonly<Record<string, (request: Request) => Response | Promise<Response>>>,
) => {
  const invocations: Array<Invocation> = [];
  const namespace: DispatchNamespace = {
    get: (script, _args, options) => {
      const app = scripts[script];

      if (app === undefined) throw new Error(`Worker not found: ${script}`);

      return {
        fetch: (input, init) => {
          const request = new Request(input, init);

          invocations.push({ script, options, request });

          return Promise.resolve(app(request));
        },
        connect: () => {
          throw new Error("connect is disabled");
        },
      };
    },
  };

  return { invocations, namespace };
};

export interface Load {
  readonly id: string;
  readonly code: WorkerLoaderWorkerCode;
  readonly options: LimitedEntrypointOptions;
}

export const fakeLoader = (app: (request: Request, code: WorkerLoaderWorkerCode) => Response) => {
  const loads: Array<Load> = [];
  const isolates = new Map<string, Promise<WorkerLoaderWorkerCode>>();
  const isolateFor = (id: string, getCode: () => Promise<WorkerLoaderWorkerCode>) => {
    const isolate = isolates.get(id) ?? getCode();

    isolates.set(id, isolate);

    return isolate;
  };
  const loader = {
    get: (id: string, getCode: () => Promise<WorkerLoaderWorkerCode>) => ({
      getEntrypoint: (_name: string | undefined, options: LimitedEntrypointOptions) => ({
        fetch: async (request: Request) => {
          const code = await isolateFor(id, getCode);

          loads.push({ id, code, options });

          return app(request, code);
        },
      }),
    }),
  };

  return { loads, loader };
};

export const fakeBucket = (objects: Readonly<Record<string, Uint8Array>>) => ({
  get: (key: string) => {
    const bytes = objects[key];

    return Promise.resolve(
      bytes === undefined ? null : { arrayBuffer: () => Promise.resolve(bytes.slice().buffer) },
    );
  },
});

interface FakeExports {
  readonly Egress: (options: { readonly props?: EgressParams }) => unknown;
  readonly AppTail: (options: { readonly props?: AppTailProps }) => unknown;
}

const exports: FakeExports = {
  Egress: (options) => ({ binding: "Egress", props: options.props }),
  AppTail: (options) => ({ binding: "AppTail", props: options.props }),
};

export const executionContext = () => ({
  waitUntil: vi.fn<(promise: Promise<unknown>) => void>(),
  passThroughOnException: vi.fn(),
  props: {},
  exports: exports as Cloudflare.Exports,
});

interface RuntimeEnvOptions {
  readonly apps?: DispatchNamespace;
  readonly loader?: ReturnType<typeof fakeLoader>["loader"];
  readonly bundles?: ReturnType<typeof fakeBucket>;
}

export const runtimeEnv = (options: RuntimeEnvOptions = {}): CloudflareBindings => ({
  APP_RUNTIME_ROOT: "reintersect.app",
  APP_RUNTIME_BACKEND_URL: BACKEND_URL,
  APP_DISPATCH_HMAC_KEY: DISPATCH_KEY,
  APP_RUNTIME_CALLBACK_KEY: CALLBACK_KEY,
  APPS: options.apps ?? fakeNamespace({}).namespace,
  LOADER: (options.loader ??
    fakeLoader(() => new Response("unused")).loader) as unknown as WorkerLoader,
  APP_BUNDLES: (options.bundles ?? fakeBucket({})) as R2Bucket,
});

export const runtimeLayer = (
  env: CloudflareBindings,
  backend: Layer.Layer<HttpClient.HttpClient>,
) =>
  Layer.mergeAll(InboundTargets.Default, EgressCredentials.Default, PreviewLoads.Default).pipe(
    Layer.provideMerge(BackendCallbacks.Default),
    Layer.provideMerge(
      Layer.mergeAll(
        backend,
        Layer.succeed(RuntimeEnv, env),
        Layer.succeed(BackendEnv, env),
        Layer.succeed(ExecutionCtx, executionContext()),
      ),
    ),
  );

interface TraceOptions {
  readonly outcome?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly logs?: ReadonlyArray<TraceLog>;
  readonly exceptions?: ReadonlyArray<TraceException>;
  readonly scriptName?: string | null;
}

export const traceItem = (options: TraceOptions = {}): TraceItem => {
  const request: TraceItemFetchEventInfoRequest = {
    headers: { ...options.headers },
    method: "POST",
    url: `${DISPATCH_ORIGIN}/reintersect`,
    getUnredacted: () => request,
  };

  return {
    event: { request, response: { status: 200 } },
    eventTimestamp: NOW_SECONDS * 1000,
    logs: [...(options.logs ?? [])],
    exceptions: [...(options.exceptions ?? [])],
    diagnosticsChannelEvents: [],
    scriptName: options.scriptName === undefined ? "app_app1_v3" : options.scriptName,
    outcome: options.outcome ?? "ok",
    executionModel: "stateless",
    truncated: false,
    cpuTime: 3,
    wallTime: 12,
  };
};
