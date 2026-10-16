import { FileSystem, Path } from "@effect/platform";
import { ReintersectCliMemberSchema, ReintersectCliWorkspaceSchema } from "@reintersect/api/apps";
import { Effect, Option, Schema } from "effect";
import {
  CREDENTIALS_DIRECTORY,
  CREDENTIALS_DIRECTORY_MODE,
  CREDENTIALS_FILE,
  CREDENTIALS_FILE_MODE,
} from "./constants";
import { CliEnvironment } from "./environment";
import { CliCredentialsError } from "./errors";

const StoredCredentialsSchema = Schema.Struct({
  version: Schema.Literal(1),
  baseUrl: Schema.String,
  apiKey: Schema.Redacted(Schema.String),
  expiresAt: Schema.NullOr(Schema.DateFromString),
  member: ReintersectCliMemberSchema,
  workspace: ReintersectCliWorkspaceSchema,
});
export type StoredCredentials = typeof StoredCredentialsSchema.Type;

const StoredCredentialsJson = Schema.parseJson(StoredCredentialsSchema, { space: 2 });

export class CliCredentials extends Effect.Service<CliCredentials>()(
  "@reintersect/sdk/cli/CliCredentials",
  {
    effect: Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const environment = yield* CliEnvironment;

      const directory = path.join(environment.configHome, CREDENTIALS_DIRECTORY);
      const file = path.join(directory, CREDENTIALS_FILE);
      const failed = (operation: "read" | "write" | "remove") => () =>
        new CliCredentialsError({ path: file, operation });

      return {
        file,
        read: Effect.gen(function* () {
          const exists = yield* fs.exists(file);

          if (!exists) return Option.none<StoredCredentials>();

          const text = yield* fs.readFileString(file);
          const stored = yield* Schema.decodeUnknown(StoredCredentialsJson)(text);

          return Option.some(stored);
        }).pipe(Effect.mapError(failed("read"))),
        write: Effect.fn("cli.credentials.write")(
          function* (credentials: StoredCredentials) {
            const text = yield* Schema.encode(StoredCredentialsJson)(credentials).pipe(
              Effect.orDie,
            );

            yield* fs.makeDirectory(directory, {
              recursive: true,
              mode: CREDENTIALS_DIRECTORY_MODE,
            });
            yield* fs.writeFileString(file, `${text}\n`, { mode: CREDENTIALS_FILE_MODE });
            yield* fs.chmod(file, CREDENTIALS_FILE_MODE);
          },
          Effect.mapError(failed("write")),
        ),
        remove: Effect.gen(function* () {
          const exists = yield* fs.exists(file);

          yield* Effect.when(fs.remove(file), () => exists);

          return exists;
        }).pipe(Effect.mapError(failed("remove"))),
      };
    }),
  },
) {}
