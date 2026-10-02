import type { BenchArgs } from "./options.ts";
import { FileSystem, Path } from "@effect/platform";
import { NodeContext, NodeRuntime } from "@effect/platform-node";
import { Console, DateTime, Effect, Option } from "effect";
import { launchBrowser } from "./browser.ts";
import { login } from "./login.ts";
import { measureTarget } from "./measure.ts";
import { benchArgs } from "./options.ts";
import { formatReport, summarizeTarget, verdictFor } from "./report.ts";

const benchmark = Effect.fn("bench.benchmark")(function* (args: BenchArgs) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const startedAt = yield* DateTime.now;
  const outDir = Option.getOrElse(args.out, () =>
    path.join("bench-results", DateTime.formatIso(startedAt).replaceAll(":", "-")),
  );
  const metric = Option.match(args.ready, {
    onNone: () => "navigationMs" as const,
    onSome: () => "readyMs" as const,
  });

  yield* fs.makeDirectory(outDir, { recursive: true });

  const browser = yield* launchBrowser(args.headed);
  const measure = { browser, ready: args.ready, outDir, runs: args.runs };
  const preview = yield* measureTarget({
    ...measure,
    target: { name: "preview", url: args.preview, storage: Option.some(args.storage) },
  });
  const local = yield* Effect.transposeMapOption(args.local, (url) =>
    measureTarget({ ...measure, target: { name: "local", url, storage: Option.none() } }),
  );
  const report = {
    preview: summarizeTarget(preview),
    local: Option.map(local, summarizeTarget),
    verdict: verdictFor({ preview, local, metric }),
  };
  const results = {
    startedAt: DateTime.formatIso(startedAt),
    browser: browser.version(),
    runs: args.runs,
    ready: Option.getOrNull(args.ready),
    verdict: report.verdict,
    summaries: [report.preview, ...Option.toArray(report.local)],
    targets: [preview, ...Option.toArray(local)],
  };

  yield* Console.log(formatReport(report));
  yield* fs.writeFileString(
    path.join(outDir, "results.json"),
    `${JSON.stringify(results, null, 2)}\n`,
  );
  yield* Console.log(`Wrote results.json and HAR files to ${outDir}`);
}, Effect.scoped);

const pageLoad = Effect.gen(function* () {
  const args = yield* benchArgs;

  yield* Effect.if(args.login, { onTrue: () => login(args), onFalse: () => benchmark(args) });
});

pageLoad.pipe(Effect.provide(NodeContext.layer), NodeRuntime.runMain);
