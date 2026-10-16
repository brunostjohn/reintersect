import type { Redacted } from "effect";
import type { CliProject } from "./project";
import { FileSystem, Path } from "@effect/platform";
import { Effect, Option, pipe, Schema } from "effect";
import {
  CREDENTIALS_DIRECTORY_MODE,
  CREDENTIALS_FILE_MODE,
  DEV_STATE_FILE,
  STATE_DIRECTORY,
  STATE_GITIGNORE,
  STATE_GITIGNORE_FILE,
} from "./constants";

const DevStateSchema = Schema.Struct({
  version: Schema.Literal(1),
  baseUrl: Schema.String,
  appId: Schema.String,
  signingSecret: Schema.Redacted(Schema.String),
});

const DevStateJson = Schema.parseJson(DevStateSchema, { space: 2 });

export interface CachedDevApp {
  readonly baseUrl: string;
  readonly appId: string;
  readonly signingSecret: Redacted.Redacted<string>;
}

export interface DevStateStore {
  readonly read: (baseUrl: string) => Effect.Effect<Option.Option<CachedDevApp>>;
  readonly write: (cached: CachedDevApp) => Effect.Effect<void>;
}

export const makeDevStateStore = Effect.fn("cli.devState.make")(function* (project: CliProject) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const file = path.join(project.devDirectory, DEV_STATE_FILE);
  const stateDirectory = path.join(project.root, STATE_DIRECTORY);
  const gitignore = path.join(stateDirectory, STATE_GITIGNORE_FILE);

  return {
    read: (baseUrl) =>
      fs.readFileString(file).pipe(
        Effect.option,
        Effect.map((text) =>
          pipe(
            text,
            Option.flatMap(Schema.decodeUnknownOption(DevStateJson)),
            Option.filter((state) => state.baseUrl === baseUrl),
          ),
        ),
      ),
    write: (cached) =>
      Effect.gen(function* () {
        const text = yield* Schema.encode(DevStateJson)({ version: 1, ...cached });

        yield* fs.makeDirectory(project.devDirectory, {
          recursive: true,
          mode: CREDENTIALS_DIRECTORY_MODE,
        });
        yield* fs.chmod(stateDirectory, CREDENTIALS_DIRECTORY_MODE);
        yield* Effect.unlessEffect(
          fs.writeFileString(gitignore, STATE_GITIGNORE),
          fs.exists(gitignore),
        );
        yield* fs.writeFileString(file, `${text}\n`, { mode: CREDENTIALS_FILE_MODE });
        yield* fs.chmod(file, CREDENTIALS_FILE_MODE);
      }).pipe(Effect.ignore),
  } satisfies DevStateStore;
});
