import {
  createReintersectApp,
  defineAction,
  defineBlock,
  toNodeHandler,
} from "@reintersect/sdk/app";
import { Block } from "@reintersect/sdk/components";
import { z } from "zod";
import { Deployment, DeploymentCard, GoNoGo, teamConfig, vercelEnv } from "./fixtures";

const base = createReintersectApp({ name: "Launchpad", env: vercelEnv, installConfig: teamConfig });

export const ready = base.addBlock(GoNoGo).addBlock(DeploymentCard).addReference(Deployment);

export const incomplete = base.addBlock(GoNoGo).addReference(Deployment);

type NextRouteContext = { readonly params: Promise<Record<string, string | string[] | undefined>> };

type NextRouteHandler = (
  request: Request,
  context: NextRouteContext,
) => Response | Promise<Response>;

export const POST: NextRouteHandler = ready.fetch;

// @ts-expect-error an app with missing pieces cannot be a Next route handler
export const PUT: NextRouteHandler = incomplete.fetch;

interface DenoServeHandlerInfo {
  readonly remoteAddr: { readonly hostname: string; readonly port: number };
  readonly completed: Promise<void>;
}

type DenoServeHandler = (
  request: Request,
  info: DenoServeHandlerInfo,
) => Response | Promise<Response>;

interface DenoServeDefaultExport {
  readonly fetch: DenoServeHandler;
}

declare function denoServe(handler: DenoServeHandler): unknown;

export const denoExport = ready satisfies DenoServeDefaultExport;

denoServe(ready.fetch);

// @ts-expect-error Deno serve rejects an incomplete app
denoServe(incomplete.fetch);

// @ts-expect-error an incomplete app does not satisfy Deno's default export contract
export const denoBroken = incomplete satisfies DenoServeDefaultExport;

declare function honoMount(
  path: string,
  // biome-ignore lint/suspicious/noExplicitAny: models Hono's mount signature.
  handler: (request: Request, ...args: any) => Response | Promise<Response>,
): unknown;

honoMount("/reintersect", ready.fetch);

// @ts-expect-error Hono rejects an incomplete app
honoMount("/broken", incomplete.fetch);

interface BunServer {
  readonly upgrade: (request: Request) => boolean;
}

interface BunServeOptions {
  readonly fetch: (request: Request, server: BunServer) => Response | Promise<Response>;
  readonly port?: number;
}

declare function bunServe(options: BunServeOptions): unknown;

bunServe({ fetch: ready.fetch, port: 3000 });

// @ts-expect-error Bun.serve rejects an incomplete app
bunServe({ fetch: incomplete.fetch, port: 3001 });

export const appAsBunDefault = ready satisfies BunServeOptions;

// @ts-expect-error an incomplete app does not satisfy Bun's serve options
export const bunBroken = incomplete satisfies BunServeOptions;

interface WorkerEnv {
  readonly VERCEL_TOKEN: string;
}

interface ExecutionContextLike {
  readonly waitUntil: (promise: Promise<unknown>) => void;
}

interface ExportedHandlerLike<Env> {
  readonly fetch?: (
    request: Request,
    env: Env,
    ctx: ExecutionContextLike,
  ) => Response | Promise<Response>;
}

export const worker = ready satisfies ExportedHandlerLike<WorkerEnv>;

// @ts-expect-error an incomplete app does not satisfy ExportedHandler
export const brokenWorker = incomplete satisfies ExportedHandlerLike<WorkerEnv>;

interface IncomingMessageLike extends AsyncIterable<Uint8Array> {
  readonly method?: string | undefined;
  readonly url?: string | undefined;
  readonly headers: Record<string, string | string[] | undefined>;
}

interface ServerResponseLike {
  statusCode: number;
  readonly headersSent: boolean;
  readonly writableFinished: boolean;
  setHeader(name: string, value: number | string | ReadonlyArray<string>): this;
  flushHeaders(): void;
  write(chunk: Uint8Array | string, callback?: (error?: Error | null) => void): boolean;
  end(chunk?: unknown, callback?: () => void): this;
  once(event: string | symbol, listener: (...args: ReadonlyArray<unknown>) => void): this;
  off(event: string | symbol, listener: (...args: ReadonlyArray<unknown>) => void): this;
}

declare function createServer(
  listener: (request: IncomingMessageLike, response: ServerResponseLike) => void,
): unknown;

createServer(toNodeHandler(ready));

// @ts-expect-error the Node adapter rejects an incomplete app
toNodeHandler(incomplete);

const reopen = defineAction(
  "reopen",
  { state: z.object({ status: z.enum(["open", "shipped"]) }) },
  async () => ({ state: { status: "open" } }),
);

const unionState = z.discriminatedUnion("status", [
  z.object({ status: z.literal("open") }),
  z.object({ status: z.literal("shipped"), shippedAt: z.string() }),
]);

export const Release = defineBlock({
  type: "release",
  props: z.object({}),
  state: unionState,
  initialState: { status: "open" },
  actions: { reopen },
}).render(async (_props, { state }) => (
  <Block summary={state.status === "shipped" ? `Shipped ${state.shippedAt}` : "Open"} />
));
