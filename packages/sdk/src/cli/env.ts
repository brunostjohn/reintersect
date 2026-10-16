import {
  REINTERSECT_APP_ENV_VALUE_MAX_BYTES,
  ReintersectAppEnvKeySchema,
  ReintersectAppEnvValueSchema,
} from "@reintersect/api/apps";
import { Array, Effect, Option, Redacted, Schema } from "effect";
import { CliOutput } from "#cli/ui/output";
import { formatTimestamp } from "#cli/ui/plainText";
import { appSession } from "./appTarget";
import { toRequestFailure, withRequestFailures } from "./client";
import { CliInputError } from "./errors";
import { readSecretValue } from "./prompt";

export type EnvTarget = "preview" | "production";

export interface EnvListOptions {
  readonly app: Option.Option<string>;
  readonly target: Option.Option<EnvTarget>;
}

export interface EnvKeyOptions {
  readonly app: Option.Option<string>;
  readonly key: string;
  readonly target: EnvTarget;
}

export interface EnvSetOptions extends EnvKeyOptions {
  readonly plain: boolean;
}

const REDEPLOY_WARNING =
  "Reintersect couldn't restart your hosted app with this change yet. Your next deploy picks it up.";

const validKey = (key: string) =>
  Schema.decodeUnknown(ReintersectAppEnvKeySchema)(key).pipe(
    Effect.mapError(
      () =>
        new CliInputError({
          detail: `"${key}" isn't a valid variable name. Use letters, digits and underscores, and start with a letter or underscore.`,
        }),
    ),
  );

const validValue = (key: string, value: Redacted.Redacted<string>) =>
  Schema.decodeUnknown(ReintersectAppEnvValueSchema)(Redacted.value(value)).pipe(
    Effect.as(value),
    Effect.mapError(
      () =>
        new CliInputError({
          detail: `The value for ${key} can be at most ${REINTERSECT_APP_ENV_VALUE_MAX_BYTES} bytes and can't contain NUL characters.`,
        }),
    ),
  );

export const envList = Effect.fn("cli.env.list")(function* ({ app, target }: EnvListOptions) {
  const output = yield* CliOutput;

  const { appId, connection, client } = yield* appSession(app);
  const { items } = yield* client.env
    .list({
      path: { appId },
      urlParams: Option.match(target, { onNone: () => ({}), onSome: (only) => ({ target: only }) }),
    })
    .pipe(withRequestFailures(connection), toRequestFailure);

  yield* output.table({
    columns: [
      { key: "key", title: "KEY" },
      { key: "target", title: "TARGET" },
      { key: "kind", title: "KIND" },
      { key: "updated", title: "UPDATED" },
    ],
    rows: Array.map(items, (item) => ({
      key: item.key,
      target: String(item.target),
      kind: item.secret ? "secret" : "plain",
      updated: formatTimestamp(item.updatedAt),
    })),
    empty: "No environment variables yet. Add one with reintersect env set KEY.",
  });
});

export const envSet = Effect.fn("cli.env.set")(function* (options: EnvSetOptions) {
  const output = yield* CliOutput;

  const key = yield* validKey(options.key);
  const { appId, connection, client } = yield* appSession(options.app);
  const value = yield* validValue(key, yield* readSecretValue(key));

  const saved = yield* client.env
    .set({
      path: { appId, target: options.target, key },
      payload: { value, secret: !options.plain },
    })
    .pipe(withRequestFailures(connection), toRequestFailure);

  yield* output.message(`Saved ${key} for ${options.target}.`, "success");
  yield* Effect.when(
    output.message(REDEPLOY_WARNING, "warning"),
    () => saved.runtimeWarning !== null,
  );
});

export const envRemove = Effect.fn("cli.env.remove")(function* (options: EnvKeyOptions) {
  const output = yield* CliOutput;

  const key = yield* validKey(options.key);
  const { appId, connection, client } = yield* appSession(options.app);

  const removed = yield* client.env
    .remove({ path: { appId, target: options.target, key } })
    .pipe(withRequestFailures(connection), toRequestFailure);

  yield* output.message(`Removed ${key} from ${options.target}.`, "success");
  yield* Effect.when(
    output.message(REDEPLOY_WARNING, "warning"),
    () => removed.runtimeWarning !== null,
  );
});
