import type { Exit, ParseResult } from "effect";
import type { RedisError } from "#errors/index";
import type {
  RawRedisStreamReadResult,
  RedisStreamTransport,
  RedisStreamTransportReader,
} from "./transport";
import { Array, Effect, Mailbox, Option, Schema } from "effect";
import { withLinkedRootSpan } from "#utils/traceContext";

const REDIS_STREAM_MAILBOX_READ_BLOCK_MILLIS = 1000;

const RedisStreamEnvelopeSchema = Schema.Struct({
  generation: Schema.String,
  kind: Schema.Literal("message", "terminal"),
  payload: Schema.String,
});

interface RedisStreamEnvelope {
  readonly generation: string;
  readonly kind: "message" | "terminal";
  readonly payload: string;
}

interface RawRedisEntry {
  readonly id: string;
  readonly fields: ReadonlyArray<string>;
}

interface ReaderState {
  readonly cursor: string;
  readonly generation?: string;
  readonly running: boolean;
}

interface AttachRedisStreamMailboxOptions<A, E, RM, RE> {
  readonly transport: RedisStreamTransport;
  readonly key: string;
  readonly decodeMessage: (payload: string) => Effect.Effect<A, ParseResult.ParseError, RM>;
  readonly decodeExit: (
    payload: string,
  ) => Effect.Effect<Exit.Exit<void, E>, ParseResult.ParseError, RE>;
}

const fieldValue = (fields: ReadonlyArray<string>, name: string) => {
  const index = fields.indexOf(name);
  return index === -1 ? undefined : fields[index + 1];
};

const entriesFromRedis = (result: RawRedisStreamReadResult) =>
  Option.fromNullable(result).pipe(
    Option.map(
      Array.flatMap(([, entries]) =>
        Array.map(entries, ([id, fields]): RawRedisEntry => ({ id, fields })),
      ),
    ),
    Option.getOrElse((): ReadonlyArray<RawRedisEntry> => []),
  );

const readEntries = (reader: RedisStreamTransportReader, key: string, cursor: string) =>
  reader
    .xread({
      streams: [{ key, after: cursor }],
      blockMilliseconds: REDIS_STREAM_MAILBOX_READ_BLOCK_MILLIS,
    })
    .pipe(Effect.map(entriesFromRedis));

const replayEntries = (reader: RedisStreamTransportReader, key: string, count?: number) =>
  reader.xrange({ key, start: "-", end: "+", count }).pipe(
    Effect.map(
      Array.map(
        ([id, fields]): RawRedisEntry => ({
          id,
          fields,
        }),
      ),
    ),
  );

const decodeEnvelope = (entry: RawRedisEntry) =>
  Schema.decodeUnknown(RedisStreamEnvelopeSchema)({
    generation: fieldValue(entry.fields, "generation"),
    kind: fieldValue(entry.fields, "kind"),
    payload: fieldValue(entry.fields, "payload"),
  });

const attachRedisStreamMailboxResult = Effect.fn("RedisClientService.stream.mailbox.attach")(
  function* <A, E, RM, RE>(options: AttachRedisStreamMailboxOptions<A, E, RM, RE>) {
    const reader = yield* options.transport.reader;
    const mailbox = yield* Mailbox.make<A, E | RedisError | ParseResult.ParseError>();

    yield* Effect.addFinalizer(() => mailbox.shutdown.pipe(Effect.asVoid));

    const processEnvelope = Effect.fn("RedisClientService.stream.mailbox.processEnvelope")(
      function* (envelope: RedisStreamEnvelope) {
        if (envelope.kind === "message") {
          const message = yield* options.decodeMessage(envelope.payload);
          yield* mailbox.offer(message);
          return false;
        }

        const exit = yield* options.decodeExit(envelope.payload);
        yield* mailbox.done(exit);
        return true;
      },
    );

    const processEntries = Effect.fn("RedisClientService.stream.mailbox.processEntries")(function* (
      state: ReaderState,
      entries: ReadonlyArray<RawRedisEntry>,
    ) {
      if (entries.length === 0) return state;

      const decoded = yield* Effect.forEach(entries, (entry) =>
        decodeEnvelope(entry).pipe(Effect.map((envelope) => ({ entry, envelope }))),
      );
      const generation = state.generation ?? decoded[0]?.envelope.generation;

      if (generation === undefined) return state;

      const currentGeneration = Array.takeWhile(
        decoded,
        ({ envelope }) => envelope.generation === generation,
      );
      const generationChanged = currentGeneration.length < decoded.length;
      const terminals = yield* Effect.forEach(currentGeneration, ({ envelope }) =>
        processEnvelope(envelope),
      );
      const terminal = Array.some(terminals, (value) => value);

      if (generationChanged && !terminal) yield* mailbox.end;

      return {
        cursor: currentGeneration.at(-1)?.entry.id ?? state.cursor,
        generation,
        running: !(terminal || generationChanged),
      } satisfies ReaderState;
    });

    const replay = Effect.gen(function* () {
      const entries = yield* replayEntries(reader, options.key);
      return yield* processEntries(
        {
          cursor: entries.at(-1)?.id ?? "0-0",
          running: true,
        },
        entries,
      );
    });
    const replayExit = yield* Effect.exit(replay);

    if (replayExit._tag === "Failure") {
      yield* mailbox.failCause(replayExit.cause);
      return { mailbox, replayExit };
    }

    const initialState = replayExit.value;

    const pump = Effect.iterate(initialState, {
      while: ({ running }) => running,
      body: Effect.fnUntraced(function* (state: ReaderState) {
        const entries = yield* readEntries(reader, options.key, state.cursor);

        if (entries.length === 0) {
          if (state.generation === undefined) return state;

          const retained = yield* replayEntries(reader, options.key, 1);
          const [first] = retained;

          if (first !== undefined) {
            const envelope = yield* decodeEnvelope(first);
            if (envelope.generation === state.generation) return state;
          }

          yield* mailbox.end;
          return { ...state, running: false };
        }

        return yield* processEntries(state, entries);
      }, withLinkedRootSpan("RedisClientService.stream.mailbox.read")),
    }).pipe(
      Effect.catchAll((error) => mailbox.fail(error)),
      Effect.asVoid,
    );

    if (initialState.running) yield* Effect.forkScoped(pump);

    return { mailbox, replayExit };
  },
);

export const attachRedisStreamMailbox = <A, E, RM, RE>(
  options: AttachRedisStreamMailboxOptions<A, E, RM, RE>,
) => attachRedisStreamMailboxResult(options).pipe(Effect.map(({ mailbox }) => mailbox));

/**
 * Unlike {@link attachRedisStreamMailbox}, a replay failure fails the attach itself rather than
 * arriving in-band, so a caller that cannot act on a half-attached mailbox never sees one.
 */
export const attachReadyRedisStreamMailbox = Effect.fn(
  "RedisClientService.stream.mailbox.attachReady",
)(function* <A, E, RM, RE>(options: AttachRedisStreamMailboxOptions<A, E, RM, RE>) {
  const { mailbox, replayExit } = yield* attachRedisStreamMailboxResult(options);

  if (replayExit._tag === "Failure") return yield* Effect.failCause(replayExit.cause);

  return mailbox;
});
