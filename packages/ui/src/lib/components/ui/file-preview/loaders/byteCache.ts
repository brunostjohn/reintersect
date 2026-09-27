import type { FilePreviewError } from "#lib/components/ui/file-preview/errors.js";
import type {
  FetchFileBytesOptions,
  FileBytes,
  FilePreviewUrls,
} from "#lib/components/ui/file-preview/types.js";
import { Effect, Equal, Fiber, Option } from "effect";
import { ARTIFACT_IDLE_TTL, BYTE_CACHE_BUDGET } from "#lib/components/ui/file-preview/limits.js";
import { fetchFileBytes } from "./fetchFileBytes.ts";

interface InFlightLoad {
  readonly fiber: Fiber.RuntimeFiber<FileBytes, FilePreviewError>;
  readonly truncate: boolean;
  waiters: number;
}

interface ArtifactEntry {
  readonly value: unknown;
  readonly release: (value: unknown) => void;
  count: number;
  idle?: Fiber.RuntimeFiber<void>;
}

export interface RetainArtifactOptions<A, E> {
  key: string;
  acquire: Effect.Effect<A, E>;
  release: (artifact: A) => void;
}

const cachedBytes = new Map<string, FileBytes>();

const cacheSize = { total: 0 };

const inFlight = new Map<string, InFlightLoad>();

const artifacts = new Map<string, ArtifactEntry>();

const satisfies = (truncated: boolean, options: FetchFileBytesOptions) =>
  !truncated || options.truncate === true;

const evict = (key: string) => {
  const entry = cachedBytes.get(key);
  if (!entry) return;

  cachedBytes.delete(key);
  cacheSize.total -= entry.bytes.byteLength;
};

const insert = (key: string, entry: FileBytes) => {
  evict(key);
  if (entry.bytes.byteLength > BYTE_CACHE_BUDGET) return;

  cachedBytes.set(key, entry);
  cacheSize.total += entry.bytes.byteLength;

  for (const oldest of cachedBytes.keys()) {
    if (cacheSize.total <= BYTE_CACHE_BUDGET) return;
    evict(oldest);
  }
};

export const getCachedBytes = (url: string) => {
  const entry = Option.fromNullable(cachedBytes.get(url));
  if (Option.isNone(entry)) return entry;

  cachedBytes.delete(url);
  cachedBytes.set(url, entry.value);
  return entry;
};

const forgetLoad = (key: string) =>
  Effect.fiberIdWith((id) =>
    Effect.sync(() => {
      const load = inFlight.get(key);
      if (load && Equal.equals(load.fiber.id(), id)) inFlight.delete(key);
    }),
  );

const startLoad = (urls: FilePreviewUrls, options: FetchFileBytesOptions) =>
  fetchFileBytes(urls, options).pipe(
    Effect.tap((entry) => Effect.sync(() => insert(urls.inline, entry))),
    Effect.ensuring(forgetLoad(urls.inline)),
    Effect.forkDaemon,
    Effect.flatMap((fiber) =>
      Effect.sync(() => {
        const load: InFlightLoad = { fiber, truncate: options.truncate === true, waiters: 0 };
        inFlight.set(urls.inline, load);
        return load;
      }),
    ),
  );

const joinLoad = (key: string, load: InFlightLoad) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      load.waiters += 1;
    }),
    () => Fiber.join(load.fiber),
    () =>
      Effect.suspend(() => {
        load.waiters -= 1;
        if (load.waiters > 0) return Effect.void;

        if (inFlight.get(key) === load) inFlight.delete(key);
        return Fiber.interruptFork(load.fiber);
      }),
  );

export const loadBytes = (urls: FilePreviewUrls, options: FetchFileBytesOptions) =>
  Effect.suspend(() => {
    const cached = getCachedBytes(urls.inline).pipe(
      Option.filter((entry) => satisfies(entry.truncated, options)),
    );
    if (Option.isSome(cached)) return Effect.succeed(cached.value);

    const pending = Option.fromNullable(inFlight.get(urls.inline)).pipe(
      Option.filter((load) => satisfies(load.truncate, options)),
    );

    return Option.match(pending, {
      onSome: Effect.succeed,
      onNone: () => startLoad(urls, options),
    }).pipe(Effect.flatMap((load) => joinLoad(urls.inline, load)));
  });

const releaseHandle = (key: string, entry: ArtifactEntry) => {
  const handle = { released: false };

  return () => {
    if (handle.released) return;

    handle.released = true;
    entry.count -= 1;
    if (entry.count > 0) return;

    entry.idle = Effect.runFork(
      Effect.sleep(ARTIFACT_IDLE_TTL).pipe(
        Effect.andThen(() => {
          if (artifacts.get(key) === entry) artifacts.delete(key);
          entry.release(entry.value);
        }),
      ),
    );
  };
};

const retainEntry = (key: string, entry: ArtifactEntry) =>
  Effect.gen(function* () {
    entry.count += 1;
    if (entry.idle) yield* Fiber.interruptFork(entry.idle);
    entry.idle = undefined;

    return { artifact: entry.value, release: releaseHandle(key, entry) };
  });

export const retainArtifact = <A, E>(options: RetainArtifactOptions<A, E>) =>
  Effect.suspend(() => {
    const existing = artifacts.get(options.key);
    if (existing) return retainEntry(options.key, existing);

    return options.acquire.pipe(
      Effect.flatMap((value) => {
        const raced = artifacts.get(options.key);
        if (raced) {
          options.release(value);
          return retainEntry(options.key, raced);
        }

        const entry: ArtifactEntry = {
          value,
          release: (artifact) => options.release(artifact as A),
          count: 0,
        };
        artifacts.set(options.key, entry);
        return retainEntry(options.key, entry);
      }),
    );
  }).pipe(Effect.map(({ artifact, release }) => ({ artifact: artifact as A, release })));

export const peekArtifact = <A>(key: string) =>
  Option.fromNullable(artifacts.get(key)).pipe(Option.map((entry) => entry.value as A));
