import type { HttpBase, HttpRoute } from "./httpHandlers";
import type { Pace } from "./pace.svelte";
import type { RpcRoute } from "./rpcFraming";
import { Array, Effect, Option } from "effect";
import { API_URL } from "$lib/constants";
import { patchUploads, type UploadSink } from "./fakeUploads";
import { respondToRpc } from "./rpcFraming";

export const STORYBOOK_AUTH_BASE = "https://storybook.invalid/auth";

export interface FakeBackend {
  readonly pace: Pace;
  readonly rpc: Readonly<Record<string, RpcRoute>>;
  readonly http: ReadonlyArray<HttpRoute>;
  readonly uploads: UploadSink;
  readonly openTab: (url: string) => void;
}

interface Target {
  readonly base: HttpBase;
  readonly path: string;
}

const installed: Array<FakeBackend> = [];

const active = () => installed.at(-1);

const absolute = (url: string) => new URL(url, globalThis.location?.href ?? "http://localhost/");

const BASES = (): ReadonlyArray<Target> => [
  { base: "auth", path: absolute(STORYBOOK_AUTH_BASE).href },
  { base: "auth", path: absolute(`${API_URL}/auth`).href },
  { base: "api", path: absolute(API_URL).href },
];

const targetOf = (url: string) => {
  const { origin, pathname } = absolute(url);
  const href = `${origin}${pathname}`;

  return Array.findFirst(BASES(), ({ path }) => href.startsWith(path)).pipe(
    Option.map(({ base, path }) => ({ base, path: href.slice(path.replace(/\/$/, "").length) })),
  );
};

const ndjson = (body: string) =>
  new Response(body, { status: 200, headers: { "content-type": "application/ndjson" } });

const handle = (
  backend: FakeBackend,
  request: Request,
  target: Target,
): Option.Option<Effect.Effect<Response>> => {
  const rpc = target.base === "api" ? backend.rpc[target.path] : undefined;

  if (rpc !== undefined) {
    return Option.some(
      Effect.promise(() => request.text()).pipe(
        Effect.flatMap((body) => respondToRpc(rpc, body)),
        Effect.map(ndjson),
      ),
    );
  }

  return Array.findFirst(
    backend.http,
    (route) =>
      route.base === target.base && route.method === request.method && route.path === target.path,
  ).pipe(Option.map((route) => route.handle(request)));
};

const fakeTab = (backend: FakeBackend) =>
  ({
    closed: false,
    opener: null,
    close: () => undefined,
    focus: () => undefined,
    location: {
      set href(url: string) {
        backend.openTab(url);
      },
    },
  }) as unknown as Window;

const patchGlobals = () => {
  const originalFetch = globalThis.fetch;
  const originalOpen = globalThis.open;
  const restoreUploads = patchUploads(() => active()?.uploads);

  const storyFetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const backend = active();
    const url = input instanceof Request ? input.url : String(input);
    const target = backend === undefined ? Option.none() : targetOf(url);

    if (backend === undefined || Option.isNone(target)) return originalFetch(input, init);

    const request =
      input instanceof Request ? new Request(input, init) : new Request(absolute(url), init);
    const handled = handle(backend, request, target.value);

    if (Option.isNone(handled)) {
      // biome-ignore lint/suspicious/noConsole: surfaces calls the story backend does not fake yet
      console.warn("[story backend] unhandled request", request.method, url);

      return originalFetch(input, init);
    }

    return Effect.runPromise(backend.pace.latency().pipe(Effect.zipRight(handled.value)));
  };

  globalThis.fetch = Object.assign(storyFetch, {
    preconnect: originalFetch.preconnect,
  }) as typeof fetch;

  globalThis.open = (url) => {
    const backend = active();
    if (backend === undefined) return originalOpen(url);

    const href = url === undefined ? "" : String(url);
    if (href.length > 0) backend.openTab(href);

    return fakeTab(backend);
  };

  return () => {
    globalThis.fetch = originalFetch;
    globalThis.open = originalOpen;
    restoreUploads();
  };
};

const restoreGlobals: Array<() => void> = [];

export const installFakeBackend = (backend: FakeBackend) => {
  if (installed.length === 0) restoreGlobals.push(patchGlobals());

  installed.push(backend);

  return () => {
    const index = installed.lastIndexOf(backend);
    if (index >= 0) installed.splice(index, 1);
    if (installed.length === 0) restoreGlobals.pop()?.();
  };
};
