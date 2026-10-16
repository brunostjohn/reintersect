import type { HttpClient } from "@effect/platform";
import type { CliCredentials } from "#cli/credentials";
import type { CliEnvironment } from "#cli/environment";
import type { BlockTree } from "#testing/types";
import {
  REINTERSECT_APP_CHECK_TREES_MAX,
  ReintersectAppCheckTreesPayloadSchema,
} from "@reintersect/api/apps";
import { Array, Effect, Layer, Option, pipe, Record, Schema } from "effect";
import { connectionOf, resolveCliAuth } from "#cli/auth";
import { makeCliClient, withRequestFailures } from "#cli/client";
import { CliHostValidatorUnavailableError, HostCatalog } from "./hostCatalog";

interface HostIssue {
  readonly path: ReadonlyArray<string | number>;
  readonly message: string;
}

const unavailable = (reason: CliHostValidatorUnavailableError["reason"]) =>
  new CliHostValidatorUnavailableError({ reason });

const signedOut = () => Effect.fail(unavailable("signedOut"));

const describeIssue = ({ message, path }: HostIssue) =>
  Array.isEmptyReadonlyArray(path)
    ? message
    : `${Array.join(Array.map(path, String), ".")}: ${message}`;

const validateOnHost = Effect.fn("cli.check.hostValidator")(function* (
  trees: ReadonlyArray<BlockTree>,
) {
  const auth = yield* resolveCliAuth.pipe(
    Effect.catchTags({ CliSignedOutError: signedOut, CliCredentialsError: signedOut }),
  );

  const connection = connectionOf(auth);
  const batches = yield* Effect.gen(function* () {
    const client = yield* makeCliClient(connection);

    const keyed = Array.map(trees, (tree, index) => ({ key: String(index), tree }));

    return yield* Effect.forEach(Array.chunksOf(keyed, REINTERSECT_APP_CHECK_TREES_MAX), (batch) =>
      Schema.decodeUnknown(ReintersectAppCheckTreesPayloadSchema)({ trees: batch }).pipe(
        Effect.flatMap((payload) => client.check.trees({ payload })),
      ),
    );
  }).pipe(
    withRequestFailures(connection),
    Effect.mapError((error) =>
      unavailable(error._tag === "CliSessionRejectedError" ? "signedOut" : "unreachable"),
    ),
  );
  const issuesByKey = Record.fromEntries(
    Array.flatMap(batches, ({ results }) =>
      Array.map(results, ({ issues, key }) => [key, issues] as const),
    ),
  );

  return Array.map(trees, (_tree, index) =>
    pipe(
      Record.get(issuesByKey, String(index)),
      Option.getOrElse((): ReadonlyArray<HostIssue> => []),
      Array.map(describeIssue),
    ),
  );
});

export const HostCatalogLive = Layer.effect(
  HostCatalog,
  Effect.map(
    Effect.context<CliEnvironment | CliCredentials | HttpClient.HttpClient>(),
    (context) => ({
      validator: (trees: ReadonlyArray<BlockTree>) =>
        validateOnHost(trees).pipe(Effect.provide(context)),
    }),
  ),
);
