import type { LogEntryView, LogStream } from "#cli/ui/types";
import type { CliClient, CliConnection } from "./client";
import { REINTERSECT_APP_LOGS_MAX } from "@reintersect/api/apps";
import { Array, Effect, Option, Schema } from "effect";
import { CliOutput } from "#cli/ui/output";
import { appSession } from "./appTarget";
import { toRequestFailure, withRequestFailures } from "./client";
import { LOGS_FOLLOW_INTERVAL, LOGS_PAGE_SIZE } from "./constants";
import { CliInputError } from "./errors";

export interface LogsOptions {
  readonly app: Option.Option<string>;
  readonly follow: boolean;
  readonly limit: Option.Option<number>;
}

interface PrintLogsOptions {
  readonly client: CliClient;
  readonly connection: CliConnection;
  readonly stream: LogStream;
  readonly appId: string;
  readonly limit: number;
  readonly after: Option.Option<Date>;
}

const printLogs = Effect.fn("cli.logs.print")(function* ({
  client,
  connection,
  stream,
  appId,
  limit,
  after,
}: PrintLogsOptions) {
  const { items } = yield* client.logs
    .list({
      path: { appId },
      urlParams: {
        limit,
        ...Option.match(after, { onNone: () => ({}), onSome: (at) => ({ after: at }) }),
      },
    })
    .pipe(withRequestFailures(connection), toRequestFailure);

  yield* stream.push(Array.map(items, (entry): LogEntryView => entry));

  return Option.orElse(
    Option.map(Array.last(items), ({ receivedAt }) => receivedAt),
    () => after,
  );
});

const validLimit = (limit: number) =>
  Schema.decodeUnknown(Schema.Int.pipe(Schema.between(1, REINTERSECT_APP_LOGS_MAX)))(limit).pipe(
    Effect.mapError(
      () =>
        new CliInputError({
          detail: `--limit takes a whole number from 1 to ${REINTERSECT_APP_LOGS_MAX}.`,
        }),
    ),
  );

export const logs = Effect.fn("cli.logs")(function* ({ app, follow, limit }: LogsOptions) {
  const output = yield* CliOutput;

  const pageSize = yield* validLimit(Option.getOrElse(limit, () => LOGS_PAGE_SIZE));
  const { appId, connection, client } = yield* appSession(app);
  const stream = yield* output.logs;
  const options = {
    client,
    connection,
    stream,
    appId,
    limit: pageSize,
  };
  const latest = yield* printLogs({ ...options, after: Option.none() });

  if (!follow) return;

  yield* stream.follow;
  yield* Effect.iterate(latest, {
    while: () => true,
    body: (after) =>
      Effect.sleep(LOGS_FOLLOW_INTERVAL).pipe(Effect.zipRight(printLogs({ ...options, after }))),
  });
}, Effect.scoped);
