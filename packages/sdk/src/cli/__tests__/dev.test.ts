import type { RecordedRequest } from "./fixtures";
import { Socket } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer, Option, Queue } from "effect";
import { dev } from "#cli/dev";
import { CliRelayStoppedError } from "#cli/errors";
import { RelaySockets } from "#cli/relaySocket";
import { WorkerRuntime } from "#cli/workerRuntime";
import {
  CredentialsLive,
  captureConsole,
  fakeHttpClient,
  memoryFileSystem,
  PathLive,
  PlainOutputLive,
  signedInEnvironment,
  testBundler,
  testPlatform,
} from "./fixtures";

const MANIFEST = {
  schemaVersion: 1,
  name: "Launchpad",
  slug: "launchpad",
  hosting: "self",
  endpoint: { url: "https://launchpad.example.com/reintersect" },
  scopes: ["replies:write"],
  egressHosts: [],
  domains: [],
  env: [{ key: "VERCEL_TOKEN", secret: true, required: true }],
  blocks: [],
  references: [],
  messageActions: [],
  events: [],
};

const DEV_APP = {
  appId: "app_dev",
  slug: "launchpad-1a2b3c",
  clientId: "rac_dev",
  devInstallId: "install_dev",
  signingSecret: "whsec_dev",
  version: {
    id: "version_1",
    appId: "app_dev",
    number: 1,
    status: "preview",
    target: "preview",
    manifestHash: "hash_1",
    bundleSha: null,
    reconsentRequired: false,
    playgroundUrl: null,
    createdAt: "2026-10-05T00:00:00.000Z",
  },
  playgroundUrl: "https://app.reintersect.com/dev/app_dev",
  created: true,
};

const scriptedSocket = (frames: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const incoming = yield* Queue.unbounded<string | number>();
    const sent: Array<string> = [];

    yield* Queue.offerAll(incoming, frames);

    return {
      sent,
      socket: {
        [Socket.TypeId]: Socket.TypeId,
        run: () => Effect.never,
        runRaw: (
          handler: (data: string) => Effect.Effect<unknown> | undefined,
          options?: { readonly onOpen?: Effect.Effect<void> },
        ) =>
          (options?.onOpen ?? Effect.void).pipe(
            Effect.zipRight(
              Effect.forever(
                Queue.take(incoming).pipe(
                  Effect.flatMap((item) =>
                    typeof item === "number"
                      ? Effect.fail(new Socket.SocketCloseError({ reason: "Close", code: item }))
                      : Effect.suspend(() => handler(item) ?? Effect.void),
                  ),
                ),
              ),
            ),
          ),
        writer: Effect.succeed((chunk: string) =>
          Effect.gen(function* () {
            sent.push(chunk);

            if (chunk.includes('"response"')) yield* Queue.offer(incoming, 4006);
          }),
        ),
      } as unknown as Socket.Socket,
    };
  });

describe("reintersect dev", () => {
  it.effect("syncs the dev app, serves the app locally and relays deliveries to it", () => {
    const requests: Array<RecordedRequest> = [];
    const handlerEnvs: Array<Readonly<Record<string, string>>> = [];
    const lines: Array<string> = [];

    return Effect.gen(function* () {
      const relay = yield* scriptedSocket([
        JSON.stringify({ kind: "ready" }),
        JSON.stringify({
          kind: "delivery",
          deliveryId: "delivery_1",
          request: {
            method: "POST",
            path: "/",
            headers: { "content-type": "application/json", "webhook-id": "delivery_1" },
            body: JSON.stringify({ type: "block.render" }),
          },
        }),
      ]);
      const exit = yield* Effect.exit(
        dev({ entry: Option.none(), port: Option.none() }).pipe(
          captureConsole(lines),
          Effect.provide(
            Layer.succeed(RelaySockets, {
              ensureSupported: Effect.void,
              open: () => Effect.succeed(relay.socket),
            }),
          ),
        ),
      );
      const sync = requests.find(({ path }) => path === "/v0/apps/dev");
      const replayed = requests.find(({ path }) => path === "/");

      expect(exit).toStrictEqual(Exit.fail(new CliRelayStoppedError({ reason: "superseded" })));
      expect(sync).toMatchObject({ method: "PUT", json: { manifest: { slug: "launchpad" } } });
      expect(handlerEnvs).toStrictEqual([
        {
          VERCEL_TOKEN: "vercel-local",
          REINTERSECT_APP_SIGNING_SECRET: "whsec_dev",
          REINTERSECT_APP_CLIENT_ID: "rac_dev",
          REINTERSECT_BASE_URL: "https://api.reintersect.com",
        },
      ]);
      expect(replayed).toMatchObject({ method: "POST", json: { type: "block.render" } });
      expect(JSON.parse(relay.sent[0] ?? "{}")).toStrictEqual({
        kind: "hello",
        devInstallId: "install_dev",
        appVersionHash: "hash_1",
      });
      expect(lines.join("\n")).toContain("Playground: https://app.reintersect.com/dev/app_dev");
      expect(lines.join("\n")).toContain("Connected.");
      expect(lines.join("\n")).toContain("block.render 200");
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          fakeHttpClient(requests, ({ path }) =>
            path === "/v0/apps/dev"
              ? { status: 200, body: DEV_APP }
              : { status: 200, body: { tree: {} } },
          ),
          testPlatform({
            importFile: () =>
              Effect.succeed({
                appExport: "app",
                manifest: MANIFEST,
                createHandler: (env: Readonly<Record<string, string>>) => {
                  handlerEnvs.push(env);

                  return () => undefined;
                },
              }),
          }),
          testBundler([], [{ _tag: "Built" }]),
          Layer.succeed(WorkerRuntime, { start: () => Effect.die("not used") }),
          CredentialsLive,
          PlainOutputLive,
        ).pipe(
          Layer.provideMerge(
            Layer.mergeAll(
              signedInEnvironment(),
              memoryFileSystem(
                new Map([
                  ["/project/src/app.ts", "export const app = {}"],
                  ["/project/.dev.vars", '# local\nVERCEL_TOKEN="vercel-local"\n'],
                ]),
              ),
              PathLive,
            ),
          ),
        ),
      ),
    );
  });
});
