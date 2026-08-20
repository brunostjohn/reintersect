import type {
  Cause,
  Chunk,
  Duration,
  Effect,
  Exit,
  Mailbox,
  ParseResult,
  Schema,
  Scope,
} from "effect";
import type { RedisError } from "#errors/index";

export interface RedisStreamEntry {
  readonly id: string;
  readonly fields: Readonly<Record<string, string>>;
}

export interface RedisStreamReadResult {
  readonly key: string;
  readonly entries: ReadonlyArray<RedisStreamEntry>;
}

export interface RedisStreamTarget {
  readonly key: string;
  readonly after: string;
}

export interface RedisStreamAddOptions {
  readonly key: string;
  readonly id?: string;
  readonly fields: Readonly<Record<string, string>>;
}

export interface RedisStreamReadOptions {
  readonly streams: ReadonlyArray<RedisStreamTarget>;
  readonly count?: number;
  readonly block?: Duration.DurationInput;
}

export interface RedisStreamRangeOptions {
  readonly key: string;
  readonly start?: string;
  readonly end?: string;
  readonly count?: number;
}

export interface RedisStreamDeleteOptions {
  readonly key: string;
  readonly ids: ReadonlyArray<string>;
}

export interface RedisStreamTrimOptions {
  readonly key: string;
  readonly maxLength: number;
  readonly approximate?: boolean;
}

export interface RedisMailbox<A, E, R = never> {
  readonly id: string;
  readonly offer: (message: A) => Effect.Effect<boolean, RedisError | ParseResult.ParseError, R>;
  readonly offerAll: (
    messages: Iterable<A>,
  ) => Effect.Effect<Chunk.Chunk<A>, RedisError | ParseResult.ParseError, R>;
  readonly fail: (error: E) => Effect.Effect<boolean, RedisError | ParseResult.ParseError, R>;
  readonly failCause: (
    cause: Cause.Cause<E>,
  ) => Effect.Effect<boolean, RedisError | ParseResult.ParseError, R>;
  readonly done: (
    exit: Exit.Exit<void, E>,
  ) => Effect.Effect<boolean, RedisError | ParseResult.ParseError, R>;
  readonly end: Effect.Effect<boolean, RedisError | ParseResult.ParseError, R>;
  readonly attach: Effect.Effect<
    Mailbox.ReadonlyMailbox<A, E | RedisError | ParseResult.ParseError>,
    RedisError,
    Scope.Scope | R
  >;
  readonly expire: (duration: Duration.DurationInput) => Effect.Effect<boolean, RedisError>;
  readonly destroy: Effect.Effect<boolean, RedisError>;
}

export interface RedisMailboxOptions<A, I, RM, E = never, EI = never, RE = never> {
  readonly id?: string;
  readonly message: Schema.Schema<A, I, RM>;
  readonly error?: Schema.Schema<E, EI, RE>;
}

/** Omitting `error` leaves the failure parameters unbound, so they fall back to `never`. */
export type RedisMailboxFactory = <A, I, RM, E = never, EI = never, RE = never>(
  options: RedisMailboxOptions<A, I, RM, E, EI, RE>,
) => RedisMailbox<A, E, RM | RE>;

export interface RedisStreamAtomicTransitionOptions {
  readonly mailboxId: string;
  readonly script: string;
  readonly arguments: ReadonlyArray<string>;
}

export type RedisStreamAtomicTransition = (
  options: RedisStreamAtomicTransitionOptions,
) => Effect.Effect<unknown, RedisError>;

export interface RedisStreamCommands {
  readonly xadd: (options: RedisStreamAddOptions) => Effect.Effect<string, RedisError>;
  readonly xread: (
    options: RedisStreamReadOptions,
  ) => Effect.Effect<ReadonlyArray<RedisStreamReadResult>, RedisError>;
  readonly xrange: (
    options: RedisStreamRangeOptions,
  ) => Effect.Effect<ReadonlyArray<RedisStreamEntry>, RedisError>;
  readonly xrevrange: (
    options: RedisStreamRangeOptions,
  ) => Effect.Effect<ReadonlyArray<RedisStreamEntry>, RedisError>;
  readonly xlen: (key: string) => Effect.Effect<number, RedisError>;
  readonly xdel: (options: RedisStreamDeleteOptions) => Effect.Effect<number, RedisError>;
  readonly xtrim: (options: RedisStreamTrimOptions) => Effect.Effect<number, RedisError>;
  readonly mailbox: RedisMailboxFactory;
}
