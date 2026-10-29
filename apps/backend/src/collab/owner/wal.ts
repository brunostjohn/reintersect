import type { StoryWalEntry } from "#collab/types";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import {
  Array,
  Chunk,
  Clock,
  Duration,
  Effect,
  Either,
  Option,
  pipe,
  Schema,
  Stream,
} from "effect";
import * as Y from "yjs";
import {
  STORY_COLLAB_WAL_MAX_LENGTH,
  STORY_COLLAB_WAL_PAGE_SIZE,
  STORY_COLLAB_WAL_TTL,
} from "#collab/config";
import { encodeUpdate } from "#collab/owner/yjs";

const WalFieldsSchema = Schema.Struct({
  update: Schema.Uint8ArrayFromBase64,
  at: Schema.NumberFromString,
});

const WAL_TTL_MILLIS = Duration.toMillis(STORY_COLLAB_WAL_TTL);

const AppendRepliesSchema = Schema.Tuple(
  Schema.Tuple(Schema.Null, Schema.String),
  Schema.Tuple(Schema.Null, Schema.Number),
);

export const storyWalKey = (room: string) => `reintersect::collab::wal::${room}`;

const walFailure = (message: string, error: unknown) =>
  new RedisError({
    cause: new RedisGenericCause({ message, originalError: Option.some(error) }),
  });

const walCommand = <A>(message: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (error) => walFailure(message, error) });

interface AppendWalOptions {
  readonly room: string;
  readonly update: Uint8Array;
}

export const appendWal = Effect.fn("collab.wal.append")(function* ({
  room,
  update,
}: AppendWalOptions) {
  const redis = yield* RedisClientService;

  yield* Effect.annotateCurrentSpan({ room, bytes: update.byteLength });

  const key = storyWalKey(room);
  const at = yield* Clock.currentTimeMillis;
  const replies = yield* walCommand("Failed to append to the story write-ahead log.", () =>
    redis.getConnection
      .multi()
      .xadd(
        key,
        "MAXLEN",
        "~",
        STORY_COLLAB_WAL_MAX_LENGTH,
        "*",
        "update",
        encodeUpdate(update),
        "at",
        String(at),
      )
      .pexpire(key, WAL_TTL_MILLIS)
      .exec(),
  );
  const [[, id]] = yield* Schema.decodeUnknown(AppendRepliesSchema)(replies).pipe(
    Effect.catchTag("ParseError", (error) =>
      Effect.fail(walFailure("Redis did not append the story write-ahead log.", error)),
    ),
  );

  return id;
});

interface ReadWalOptions {
  readonly room: string;
  readonly after?: string;
}

const walPages = Effect.fn("collab.wal.pages")(function* ({ room, after }: ReadWalOptions) {
  const redis = yield* RedisClientService;

  const key = storyWalKey(room);

  return Stream.paginateChunkEffect(after === undefined ? "-" : `(${after}`, (start) =>
    redis.stream.xrange({ key, start, count: STORY_COLLAB_WAL_PAGE_SIZE }).pipe(
      Effect.map(
        (page) =>
          [
            Chunk.fromIterable(page),
            pipe(
              Array.last(page),
              Option.filter(() => page.length === STORY_COLLAB_WAL_PAGE_SIZE),
              Option.map(({ id }) => `(${id}`),
            ),
          ] as const,
      ),
    ),
  );
});

export const readWal = Effect.fn("collab.wal.read")(function* (options: ReadWalOptions) {
  const raw = yield* walPages(options).pipe(Effect.flatMap(Stream.runCollect));
  const entries = yield* Effect.forEach(raw, ({ id, fields }) =>
    Schema.decodeUnknown(WalFieldsSchema)(fields).pipe(
      Effect.map(({ update, at }): StoryWalEntry => ({ id, update, at })),
      Effect.orDie,
    ),
  );

  yield* Effect.annotateCurrentSpan({ room: options.room, entries: entries.length });

  return entries;
});

interface TrimWalOptions {
  readonly room: string;
  readonly minId: string;
}

export const trimWal = Effect.fn("collab.wal.trim")(function* ({ room, minId }: TrimWalOptions) {
  const redis = yield* RedisClientService;

  yield* Effect.annotateCurrentSpan({ room });

  return yield* walCommand("Failed to trim the story write-ahead log.", () =>
    redis.getConnection.xtrim(storyWalKey(room), "MINID", minId),
  );
});

const WAL_ID_PATTERN = /^(\d+)-(\d+)$/;

export const nextWalId = (id: string) =>
  Option.match(Option.fromNullable(WAL_ID_PATTERN.exec(id)), {
    onNone: () => id,
    onSome: ([, millis, sequence]) => `${millis}-${BigInt(sequence) + 1n}`,
  });

export const snapshotCovers = (snapshot: Y.Snapshot) => (update: Uint8Array) =>
  Either.getOrElse(
    Either.try(() => Y.snapshotContainsUpdate(snapshot, update)),
    () => false,
  );

interface TrimCoveredWalOptions {
  readonly room: string;
  readonly after: Option.Option<string>;
  readonly covers: (update: Uint8Array) => boolean;
}

export const trimCoveredWal = Effect.fn("collab.wal.trimCovered")(function* ({
  room,
  after,
  covers,
}: TrimCoveredWalOptions) {
  yield* Effect.annotateCurrentSpan({ room });

  const pages = yield* walPages({ room, after: Option.getOrUndefined(after) });
  const covered = yield* pages.pipe(
    Stream.takeWhile(({ fields }) =>
      Option.exists(Schema.decodeUnknownOption(WalFieldsSchema)(fields), ({ update }) =>
        covers(update),
      ),
    ),
    Stream.runLast,
  );

  yield* Option.match(covered, {
    onNone: () => Effect.void,
    onSome: ({ id }) => trimWal({ room, minId: nextWalId(id) }),
  });

  return Option.map(covered, ({ id }) => id);
});
