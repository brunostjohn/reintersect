import type { MemoryBenchmark } from "#evals/memory/bench/types";
import { createHash } from "node:crypto";
import {
  FileSystem,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  Path,
} from "@effect/platform";
import { Array, Effect, Match, Option, Schema, Stream } from "effect";
import { makeEvalProgress } from "#evals/progress";

const LOCOMO_URL = "https://raw.githubusercontent.com/snap-research/locomo/main/data/locomo10.json";

const LOCOMO_PLUS_URL =
  "https://raw.githubusercontent.com/xjtuleeyf/Locomo-Plus/main/data/locomo_plus.json";

const MEGABYTE = 1_000_000;

const LICENCES_FILE = "LICENSES.md";

const MEMORY_BENCH_LICENCES = `# Benchmark data licences

This directory holds third-party benchmark data downloaded by \`pnpm evals memory bench-fetch\`.
None of it is redistributed, committed, or shipped in the product.

| Benchmark | Source | Licence | Use |
| --- | --- | --- | --- |
| LoCoMo | snap-research/locomo | CC BY-NC 4.0 | internal evaluation only, never redistributed |
| LoCoMo-Plus | xjtuleeyf/Locomo-Plus | CC BY-NC 4.0 (inherits LoCoMo) | internal evaluation only, never redistributed |
`;

class MemoryBenchFetchError extends Schema.TaggedError<MemoryBenchFetchError>()(
  "MemoryBenchFetchError",
  {
    url: Schema.String,
    path: Schema.String,
    bytes: Schema.Number,
    expectedMinBytes: Schema.Number,
  },
) {}

interface BenchmarkDownload {
  readonly minBytes: number;
  readonly path: string;
  readonly url: string;
}

const LOCOMO_DOWNLOADS = [
  { minBytes: MEGABYTE, path: "locomo/locomo10.json", url: LOCOMO_URL },
] satisfies ReadonlyArray<BenchmarkDownload>;

const LOCOMO_PLUS_DOWNLOADS = [
  ...LOCOMO_DOWNLOADS,
  { minBytes: 10_000, path: "locomo-plus/locomo_plus.json", url: LOCOMO_PLUS_URL },
] satisfies ReadonlyArray<BenchmarkDownload>;

const benchmarkDownloads = (benchmark: MemoryBenchmark) =>
  Match.value(benchmark).pipe(
    Match.when("locomo", (): ReadonlyArray<BenchmarkDownload> => LOCOMO_DOWNLOADS),
    Match.when("locomo-plus", (): ReadonlyArray<BenchmarkDownload> => LOCOMO_PLUS_DOWNLOADS),
    Match.orElse((): ReadonlyArray<BenchmarkDownload> => Array.empty<BenchmarkDownload>()),
  );

const hashFile = Effect.fn("evals.memory.bench.hashFile")(function* (target: string) {
  const fileSystem = yield* FileSystem.FileSystem;

  const hash = createHash("sha256");
  yield* Stream.runForEach(fileSystem.stream(target), (chunk) =>
    Effect.sync(() => {
      hash.update(chunk);
    }),
  );

  return hash.digest("hex");
});

interface DownloadOptions {
  readonly dataDir: string;
  readonly download: BenchmarkDownload;
}

const downloadBenchmarkFile = Effect.fn("evals.memory.bench.download")(function* ({
  dataDir,
  download,
}: DownloadOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const client = yield* HttpClient.HttpClient;

  const target = path.join(dataDir, download.path);
  const existing = yield* Effect.option(fileSystem.stat(target));
  const existingBytes = Option.match(existing, {
    onNone: () => 0,
    onSome: (info) => Number(info.size),
  });

  if (existingBytes >= download.minBytes) {
    const sha256 = yield* hashFile(target);

    return { bytes: existingBytes, path: download.path, sha256, skipped: true };
  }

  yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });

  const hash = createHash("sha256");
  yield* HttpClientResponse.stream(
    client
      .execute(HttpClientRequest.get(download.url))
      .pipe(Effect.andThen(HttpClientResponse.filterStatusOk)),
  ).pipe(
    Stream.tap((chunk) =>
      Effect.sync(() => {
        hash.update(chunk);
      }),
    ),
    Stream.run(fileSystem.sink(target)),
  );

  const written = yield* fileSystem.stat(target);
  const bytes = Number(written.size);
  if (bytes < download.minBytes) {
    return yield* new MemoryBenchFetchError({
      bytes,
      expectedMinBytes: download.minBytes,
      path: download.path,
      url: download.url,
    });
  }

  return { bytes, path: download.path, sha256: hash.digest("hex"), skipped: false };
});

const writeBenchmarkLicences = Effect.fn("evals.memory.bench.licences")(function* (
  dataDir: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  yield* fileSystem.makeDirectory(dataDir, { recursive: true });
  yield* fileSystem.writeFileString(path.join(dataDir, LICENCES_FILE), MEMORY_BENCH_LICENCES);
});

export interface FetchMemoryBenchmarkOptions {
  readonly benchmark: MemoryBenchmark;
  readonly dataDir: string;
}

export const fetchMemoryBenchmark = Effect.fn("evals.memory.bench.fetchBenchmark")(function* ({
  benchmark,
  dataDir,
}: FetchMemoryBenchmarkOptions) {
  const downloads = benchmarkDownloads(benchmark);
  const progress = yield* makeEvalProgress(`bench-fetch ${benchmark}`, downloads.length);

  yield* writeBenchmarkLicences(dataDir);

  const files = yield* Effect.forEach(downloads, (download) =>
    downloadBenchmarkFile({ dataDir, download }).pipe(
      Effect.tap((file) =>
        progress.step(
          `${file.path} ${file.bytes} bytes sha256=${file.sha256}${file.skipped ? " (existing)" : ""}`,
        ),
      ),
    ),
  );

  return {
    benchmark,
    dataDir,
    licences: LICENCES_FILE,
    files,
  };
});
