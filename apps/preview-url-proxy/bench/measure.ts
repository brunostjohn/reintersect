import type { Browser, Page, Response } from "@playwright/test";
import type { BenchTarget, NetworkEvent } from "./types.ts";
import { FileSystem, Path } from "@effect/platform";
import { Array, Chunk, Clock, Console, Effect, Option, Queue } from "effect";
import { attempt, openContext } from "./browser.ts";
import { BenchNavigationError } from "./errors.ts";
import { redactHar } from "./har.ts";
import { summarizeNetwork, watchNetwork } from "./network.ts";
import { pageTimings, readyAt } from "./page.ts";
import { formatNumber } from "./report.ts";

const LOAD_TIMEOUT_MS = 180_000;

const FCP_WAIT_MS = 5000;

const HTTP_ERROR_STATUS = 400;

const waitForReady = Effect.fn("bench.waitForReady")(function* (page: Page, selector: string) {
  const handle = yield* attempt("page.waitForFunction", () =>
    page.waitForFunction(readyAt, selector, { polling: "raf", timeout: LOAD_TIMEOUT_MS }),
  );

  return yield* attempt("handle.jsonValue", () => handle.jsonValue());
});

interface MeasureLoadOptions {
  readonly page: Page;
  readonly network: Queue.Queue<NetworkEvent>;
  readonly target: BenchTarget;
  readonly ready: Option.Option<string>;
  readonly navigate: () => Promise<Response | null>;
}

const measureLoad = Effect.fn("bench.measureLoad")(function* ({
  page,
  network,
  target,
  ready,
  navigate,
}: MeasureLoadOptions) {
  yield* Queue.takeAll(network);

  const startedAt = yield* Clock.currentTimeMillis;
  const response = yield* attempt("page.navigate", navigate);
  const landedHost = new URL(page.url()).host;
  const status = response?.status() ?? null;

  yield* Effect.fail(
    new BenchNavigationError({
      target: target.name,
      expectedHost: target.url.host,
      landedHost,
      status,
      message: `${target.name} landed on ${landedHost} with status ${status}; refresh the session with --login when the preview asks for sign-in`,
    }),
  ).pipe(Effect.when(() => landedHost !== target.url.host || (status ?? 0) >= HTTP_ERROR_STATUS));

  const readyMs = yield* Option.match(ready, {
    onNone: () => Effect.succeed(null),
    onSome: (selector) => waitForReady(page, selector),
  });
  const finishedAt = yield* Clock.currentTimeMillis;
  const timings = yield* attempt("page.evaluate", () => page.evaluate(pageTimings, FCP_WAIT_MS));
  const events = yield* Queue.takeAll(network);

  return {
    ...timings,
    readyMs,
    wallMs: finishedAt - startedAt,
    ...summarizeNetwork(Chunk.toReadonlyArray(events)),
  };
});

interface MeasureContextOptions {
  readonly browser: Browser;
  readonly target: BenchTarget;
  readonly ready: Option.Option<string>;
  readonly har: string;
}

const measureContext = Effect.fn("bench.measureContext")(function* ({
  browser,
  target,
  ready,
  har,
}: MeasureContextOptions) {
  const context = yield* openContext(browser, {
    storageState: Option.getOrUndefined(target.storage),
    recordHar: { path: har, content: "omit" },
  });
  const page = yield* attempt("context.newPage", () => context.newPage());
  const cdp = yield* attempt("context.newCDPSession", () => context.newCDPSession(page));
  const network = yield* watchNetwork(cdp);
  const load = { page, network, target, ready };

  const cold = yield* measureLoad({
    ...load,
    navigate: () => page.goto(target.url.href, { waitUntil: "load", timeout: LOAD_TIMEOUT_MS }),
  });
  const warm = yield* measureLoad({
    ...load,
    navigate: () => page.reload({ waitUntil: "load", timeout: LOAD_TIMEOUT_MS }),
  });

  return { cold, warm };
}, Effect.scoped);

interface MeasureRunOptions {
  readonly browser: Browser;
  readonly target: BenchTarget;
  readonly ready: Option.Option<string>;
  readonly outDir: string;
  readonly run: number;
}

const measureRun = Effect.fn("bench.measureRun")(function* ({
  outDir,
  run,
  ...options
}: MeasureRunOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const scratch = yield* fs.makeTempDirectoryScoped({ prefix: "rei-bench-" });
  const rawHar = path.join(scratch, "run.har");
  const har = path.join(outDir, `${options.target.name}-run-${run}.har`);
  const { cold, warm } = yield* measureContext({ ...options, har: rawHar });

  yield* redactHar({ from: rawHar, to: har });
  yield* Console.log(
    `${options.target.name} run ${run}: cold load ${formatNumber(cold.navigationMs, "ms")}, warm load ${formatNumber(warm.navigationMs, "ms")}`,
  );

  return { run, har, cold, warm };
}, Effect.scoped);

interface MeasureTargetOptions {
  readonly browser: Browser;
  readonly target: BenchTarget;
  readonly ready: Option.Option<string>;
  readonly outDir: string;
  readonly runs: number;
}

export const measureTarget = Effect.fn("bench.measureTarget")(
  ({ runs, ...options }: MeasureTargetOptions) =>
    Effect.forEach(Array.range(1, runs), (run) => measureRun({ ...options, run })).pipe(
      Effect.map((results) => ({
        name: options.target.name,
        url: options.target.url.href,
        runs: results,
      })),
    ),
);
