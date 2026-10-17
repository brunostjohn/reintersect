import type { ZeroOptions } from "@reintersect/database/zero";
import { Predicate, Schema } from "effect";

type ZeroLogSink = NonNullable<ZeroOptions["logSink"]>;
type ZeroLogLevel = Parameters<ZeroLogSink["log"]>[0];
type ZeroLogContext = Parameters<ZeroLogSink["log"]>[1];

const ConnectionLifecycleClientError = Schema.Struct({
  name: Schema.Literal("ClientError"),
  errorBody: Schema.Struct({
    origin: Schema.Literal("client"),
    kind: Schema.Literal(
      "AbruptClose",
      "CleanClose",
      "ClientClosed",
      "ConnectTimeout",
      "Hidden",
      "Offline",
      "PingTimeout",
      "PullTimeout",
    ),
  }),
});

const isConnectionLifecycleError = Schema.is(ConnectionLifecycleClientError);

const isRejectedMutationNotice = Schema.is(
  Schema.String.pipe(
    Schema.pattern(/^Mutation ".+" rejected because Zero is (?:offline|closed|in error state)\. /),
  ),
);

const isConnectionNotice = (level: ZeroLogLevel, args: ReadonlyArray<unknown>) =>
  (level === "error" && args.some(isConnectionLifecycleError)) ||
  (level === "warn" && isRejectedMutationNotice(args[0]));

const consoleLevel = (level: ZeroLogLevel, args: ReadonlyArray<unknown>) =>
  isConnectionNotice(level, args) ? "info" : level;

const replaceErrors = (_key: string, value: unknown) =>
  Predicate.isError(value)
    ? {
        name: value.name,
        message: value.message,
        stack: value.stack,
        ...("cause" in value ? { cause: value.cause } : {}),
      }
    : value;

const consoleArgument = (value: unknown) =>
  Predicate.isObject(value) ? JSON.stringify(value, replaceErrors) : value;

export const zeroLogSink: ZeroLogSink = {
  log: (level: ZeroLogLevel, context: ZeroLogContext, ...args: unknown[]) => {
    const prefix = Object.entries(context ?? {}).map(([key, value]) =>
      value === undefined ? key : `${key}=${String(value)}`,
    );

    // biome-ignore lint/suspicious/noConsole: Zero's log sink replaces its default console sink
    console[consoleLevel(level, args)](...prefix, ...args.map(consoleArgument));
  },
};
