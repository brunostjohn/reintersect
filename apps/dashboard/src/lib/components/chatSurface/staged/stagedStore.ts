import type { StagedEntry, StagedPublishedMark, StagedStoreShape } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { Array, Context, Effect, Either, Option, Schema } from "effect";
import { publishedMarksOf, publishedSince, rememberPublished } from "./stagedPublished";

const DATABASE_NAME = "reintersect-staged-messages";

const DATABASE_VERSION = 1;

const ENTRIES = "entries";

const META = "meta";

const DEVICE_KEY = "deviceId";

const ACTIVE_MEMBER_KEY = "activeMember";

const PUBLISHED_KEY = "published";

export class StagedStoreUnavailable extends Schema.TaggedError<StagedStoreUnavailable>()(
  "StagedStoreUnavailable",
  {},
) {}

export class StagedStore extends Context.Tag("@reintersect/dashboard/staged/StagedStore")<
  StagedStore,
  StagedStoreShape
>() {}

interface TransactOptions<A> {
  readonly store: typeof ENTRIES | typeof META;
  readonly mode: IDBTransactionMode;
  readonly run: (objectStore: IDBObjectStore, result: { current: A }) => void;
  readonly initial: A;
}

const unavailable = () => new StagedStoreUnavailable();

const openDatabase = Effect.async<IDBDatabase, StagedStoreUnavailable>((resume) => {
  const opened = Either.try(() => globalThis.indexedDB.open(DATABASE_NAME, DATABASE_VERSION));

  if (Either.isLeft(opened)) {
    resume(Effect.fail(unavailable()));
    return;
  }

  const request = opened.right;

  request.onupgradeneeded = () => {
    const database = request.result;

    for (const name of [...database.objectStoreNames]) database.deleteObjectStore(name);
    database.createObjectStore(ENTRIES, { keyPath: "messageId" });
    database.createObjectStore(META);
  };
  request.onsuccess = () => resume(Effect.succeed(request.result));
  request.onerror = () => resume(Effect.fail(unavailable()));
  request.onblocked = () => resume(Effect.fail(unavailable()));
}).pipe(Effect.withSpan("stagedStore.open"));

const transactIn =
  (database: Effect.Effect<IDBDatabase, StagedStoreUnavailable>) =>
  <A>({ store, mode, run, initial }: TransactOptions<A>) =>
    database.pipe(
      Effect.flatMap((connection) =>
        Effect.async<A, StagedStoreUnavailable>((resume) => {
          const started = Either.try(() => connection.transaction(store, mode));

          if (Either.isLeft(started)) {
            resume(Effect.fail(unavailable()));
            return;
          }

          const transaction = started.right;
          const result = { current: initial };

          transaction.oncomplete = () => resume(Effect.succeed(result.current));
          transaction.onerror = () => resume(Effect.fail(unavailable()));
          transaction.onabort = () => resume(Effect.fail(unavailable()));
          if (Either.isLeft(Either.try(() => run(transaction.objectStore(store), result)))) {
            Either.try(() => transaction.abort());
          }
        }),
      ),
    );

const readMeta = (objectStore: IDBObjectStore, key: string, onValue: (value: unknown) => void) => {
  const request = objectStore.get(key);

  request.onsuccess = () => onValue(request.result);
};

export const indexedDbStagedStore = Effect.gen(function* () {
  const database = yield* Effect.cached(openDatabase);
  const transact = transactIn(database);

  const get = (messageId: string) =>
    transact<Option.Option<StagedEntry>>({
      store: ENTRIES,
      mode: "readonly",
      initial: Option.none(),
      run: (objectStore, result) => {
        const request = objectStore.get(messageId);

        request.onsuccess = () => {
          result.current = Option.fromNullable(request.result);
        };
      },
    });

  const list = transact<ReadonlyArray<StagedEntry>>({
    store: ENTRIES,
    mode: "readonly",
    initial: [],
    run: (objectStore, result) => {
      const request = objectStore.getAll();

      request.onsuccess = () => {
        result.current = request.result;
      };
    },
  });

  const put = (entry: StagedEntry) =>
    transact({
      store: ENTRIES,
      mode: "readwrite",
      initial: undefined,
      run: (objectStore) => {
        objectStore.put(entry);
      },
    });

  const update = (messageId: string, change: (entry: StagedEntry) => StagedEntry) =>
    transact<Option.Option<StagedEntry>>({
      store: ENTRIES,
      mode: "readwrite",
      initial: Option.none(),
      run: (objectStore, result) => {
        const request = objectStore.get(messageId);

        request.onsuccess = () => {
          if (request.result === undefined) return;

          const changed = change(request.result);

          result.current = Option.some(changed);
          objectStore.put(changed);
        };
      },
    });

  const take = (messageId: string) =>
    transact<Option.Option<StagedEntry>>({
      store: ENTRIES,
      mode: "readwrite",
      initial: Option.none(),
      run: (objectStore, result) => {
        const request = objectStore.get(messageId);

        request.onsuccess = () => {
          if (request.result === undefined) return;

          result.current = Option.some(request.result);
          objectStore.delete(messageId);
        };
      },
    });

  const deviceId = yield* Effect.cached(
    transact({
      store: META,
      mode: "readwrite",
      initial: "",
      run: (objectStore, result) =>
        readMeta(objectStore, DEVICE_KEY, (value) => {
          if (typeof value === "string" && value !== "") {
            result.current = value;
            return;
          }

          result.current = createId();
          objectStore.put(result.current, DEVICE_KEY);
        }),
    }),
  );

  const activeMember = transact<Option.Option<string>>({
    store: META,
    mode: "readonly",
    initial: Option.none(),
    run: (objectStore, result) =>
      readMeta(objectStore, ACTIVE_MEMBER_KEY, (value) => {
        result.current = Option.liftPredicate(value, Schema.is(Schema.String));
      }),
  });

  const setActiveMember = (memberId: string) =>
    transact({
      store: META,
      mode: "readwrite",
      initial: undefined,
      run: (objectStore) => {
        objectStore.put(memberId, ACTIVE_MEMBER_KEY);
      },
    });

  const markPublished = (messageId: string, publishedAt: number) =>
    transact({
      store: META,
      mode: "readwrite",
      initial: undefined,
      run: (objectStore) =>
        readMeta(objectStore, PUBLISHED_KEY, (value) => {
          objectStore.put(
            rememberPublished(publishedMarksOf(value), { messageId, publishedAt }),
            PUBLISHED_KEY,
          );
        }),
    });

  const published = (since: number) =>
    transact<ReadonlyArray<string>>({
      store: META,
      mode: "readonly",
      initial: [],
      run: (objectStore, result) =>
        readMeta(objectStore, PUBLISHED_KEY, (value) => {
          result.current = publishedSince(publishedMarksOf(value), since);
        }),
    });

  return StagedStore.of({
    get,
    list,
    put,
    update,
    take,
    deviceId,
    activeMember,
    setActiveMember,
    markPublished,
    published,
  });
});

export const makeMemoryStagedStore = () => {
  const entries = new Map<string, StagedEntry>();
  const meta = {
    deviceId: createId(),
    activeMember: Option.none<string>(),
    published: Array.empty<StagedPublishedMark>(),
  };

  const take = (messageId: string) =>
    Effect.sync(() => {
      const entry = Option.fromNullable(entries.get(messageId));

      entries.delete(messageId);

      return entry;
    });

  return StagedStore.of({
    get: (messageId) => Effect.sync(() => Option.fromNullable(entries.get(messageId))),
    list: Effect.sync(() => [...entries.values()]),
    put: (entry) =>
      Effect.sync(() => {
        entries.set(entry.messageId, entry);
      }),
    update: (messageId, change) =>
      Effect.sync(() => {
        const changed = Option.map(Option.fromNullable(entries.get(messageId)), change);

        if (Option.isSome(changed)) entries.set(messageId, changed.value);

        return changed;
      }),
    take,
    deviceId: Effect.sync(() => meta.deviceId),
    activeMember: Effect.sync(() => meta.activeMember),
    setActiveMember: (memberId) =>
      Effect.sync(() => {
        meta.activeMember = Option.some(memberId);
      }),
    markPublished: (messageId, publishedAt) =>
      Effect.sync(() => {
        meta.published = rememberPublished(meta.published, { messageId, publishedAt });
      }),
    published: (since) => Effect.sync(() => publishedSince(meta.published, since)),
  });
};
