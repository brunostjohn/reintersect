import type { Cause } from "effect";
import type {
  RedisMailbox,
  RedisMailboxFactory,
  RedisMailboxOptions,
} from "#services/redis/streamTypes";
import type { RedisStreamTransport } from "./transport";
import { createId } from "@paralleldrive/cuid2";
import { Array, Chunk, Duration, Effect, Exit, Option, Schema } from "effect";
import { attachReadyRedisStreamMailbox, attachRedisStreamMailbox } from "./mailboxReader";
import { REDIS_STREAM_MAILBOX_APPEND_SCRIPT } from "./scripts";

export const REDIS_STREAM_MAILBOX_DESTROY_TTL = Duration.seconds(5);

export const redisStreamMailboxKey = (id: string) => `reintersect::redis-stream-mailbox::${id}`;

interface AppendEnvelopeOptions {
  readonly transport: RedisStreamTransport;
  readonly key: string;
  readonly kind: "message" | "terminal";
  readonly payload: string;
}

const appendEnvelope = ({ transport, key, kind, payload }: AppendEnvelopeOptions) =>
  Effect.gen(function* () {
    const generation = yield* Effect.sync(createId);
    const result = yield* transport.eval({
      script: REDIS_STREAM_MAILBOX_APPEND_SCRIPT,
      key,
      arguments: [kind, payload, generation],
    });

    return Number(result) === 1;
  });

interface ExpireRedisStreamOptions {
  readonly transport: RedisStreamTransport;
  readonly key: string;
  readonly duration: Duration.DurationInput;
}

const expireRedisStream = ({ transport, key, duration }: ExpireRedisStreamOptions) =>
  Effect.gen(function* () {
    const decoded = Duration.decode(duration);
    const milliseconds = Duration.toMillis(decoded);

    if (!Duration.isFinite(decoded) || milliseconds < 0)
      return yield* Effect.die(
        new Error("Redis mailbox expiration must be a finite, non-negative duration."),
      );

    return yield* transport.pexpire(key, Math.ceil(milliseconds));
  });

interface MailboxCodecOptions<A, I, RM, E, EI, RE> {
  readonly message: Schema.Schema<A, I, RM>;
  readonly error: Schema.Schema<E, EI, RE>;
}

const makeMailboxCodecs = <A, I, RM, E, EI, RE>(
  options: MailboxCodecOptions<A, I, RM, E, EI, RE>,
) => {
  const messageSchema = Schema.parseJson(options.message);
  const exitSchema = Schema.parseJson(
    Schema.Exit({
      success: Schema.Void,
      failure: options.error,
      defect: Schema.Defect,
    }),
  );

  return {
    encodeMessage: Schema.encode(messageSchema),
    decodeMessage: Schema.decode(messageSchema),
    encodeExit: Schema.encode(exitSchema),
    decodeExit: Schema.decode(exitSchema),
  };
};

interface MakeRedisStreamMailboxHandleOptions<A, I, RM, E, EI, RE>
  extends MailboxCodecOptions<A, I, RM, E, EI, RE> {
  readonly transport: RedisStreamTransport;
  readonly id: string;
}

const makeRedisStreamMailboxHandle = <A, I, RM, E, EI, RE>(
  options: MakeRedisStreamMailboxHandleOptions<A, I, RM, E, EI, RE>,
): RedisMailbox<A, E, RM | RE> => {
  const key = redisStreamMailboxKey(options.id);
  const { encodeMessage, decodeMessage, encodeExit, decodeExit } = makeMailboxCodecs(options);
  const append = (kind: "message" | "terminal", payload: string) =>
    appendEnvelope({ transport: options.transport, key, kind, payload });

  const offer = Effect.fn("RedisClientService.stream.mailbox.offer")(function* (message: A) {
    const payload = yield* encodeMessage(message);
    return yield* append("message", payload);
  });

  const offerAll = Effect.fn("RedisClientService.stream.mailbox.offerAll")(function* (
    messages: Iterable<A>,
  ) {
    const chunk = Chunk.fromIterable(messages);
    const payloads = yield* Effect.forEach(chunk, (message) => encodeMessage(message));
    const results = yield* Effect.forEach(payloads, (payload) => append("message", payload));
    const rejectedAt = Array.findFirstIndex(results, (accepted) => !accepted);

    return Option.match(rejectedAt, {
      onNone: () => Chunk.empty<A>(),
      onSome: (index) => Chunk.drop(chunk, index),
    });
  });

  const done = Effect.fn("RedisClientService.stream.mailbox.done")(function* (
    exit: Exit.Exit<void, E>,
  ) {
    const payload = yield* encodeExit(exit);
    return yield* append("terminal", payload);
  });

  return {
    id: options.id,
    offer,
    offerAll,
    done,
    fail: Effect.fn("RedisClientService.stream.mailbox.fail")((error: E) => done(Exit.fail(error))),
    failCause: Effect.fn("RedisClientService.stream.mailbox.failCause")((cause: Cause.Cause<E>) =>
      done(Exit.failCause(cause)),
    ),
    end: done(Exit.succeed(undefined)),
    attach: attachRedisStreamMailbox({
      transport: options.transport,
      key,
      decodeMessage,
      decodeExit,
    }),
    expire: Effect.fn("RedisClientService.stream.mailbox.expire")(
      (duration: Duration.DurationInput) =>
        expireRedisStream({ transport: options.transport, key, duration }),
    ),
    destroy: expireRedisStream({
      transport: options.transport,
      key,
      duration: REDIS_STREAM_MAILBOX_DESTROY_TTL,
    }),
  };
};

export const makeRedisStreamMailbox = (transport: RedisStreamTransport): RedisMailboxFactory => {
  const mailbox = <A, I, RM, E, EI, RE>(options: RedisMailboxOptions<A, I, RM, E, EI, RE>) =>
    makeRedisStreamMailboxHandle({
      transport,
      id: options.id ?? createId(),
      message: options.message,
      // `Schema` is invariant in its failure type, so an omitted error schema cannot be widened
      // into the caller's `E` without asserting it. The factory signature keeps `E` at `never`
      // exactly when `error` is absent, which is the only case this branch produces.
      error: (options.error ?? Schema.Never) as Schema.Schema<E, EI, RE>,
    });

  return mailbox;
};

export interface RedisSynchronizationMailboxOptions<A, I> {
  readonly id: string;
  readonly message: Schema.Schema<A, I>;
}

export const makeRedisSynchronizationMailbox =
  (transport: RedisStreamTransport) =>
  <A, I>(options: RedisSynchronizationMailboxOptions<A, I>) => {
    const { decodeMessage, decodeExit } = makeMailboxCodecs({
      message: options.message,
      error: Schema.Never,
    });

    return {
      attach: attachReadyRedisStreamMailbox({
        transport,
        key: redisStreamMailboxKey(options.id),
        decodeMessage,
        decodeExit,
      }),
    };
  };
