import type { IrcFile, IrcSplit } from "#evals/structuring/irc/manifest";
import {
  FileSystem,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  Path,
} from "@effect/platform";
import { ChatScriptSchema } from "@reintersect/chat-structuring/script";
import { Array, Console, Effect, Option, Schema } from "effect";
import { makeEvalProgress } from "#evals/progress";
import { rawPath, scriptsDirectory, sha256Of } from "#evals/structuring/irc/cache";
import { convertIrcFile } from "#evals/structuring/irc/convert";
import {
  IRC_COMMIT,
  IRC_FILES,
  IRC_LICENCE,
  IRC_REPOSITORY,
  IRC_SPLITS,
  ircFileUrl,
} from "#evals/structuring/irc/manifest";

const ASCII_SUFFIX = ".ascii.txt";

const ANNOTATION_SUFFIX = ".annotation.txt";

export class IrcChecksumError extends Schema.TaggedError<IrcChecksumError>()("IrcChecksumError", {
  path: Schema.String,
  expected: Schema.String,
  actual: Schema.String,
}) {}

export interface ImportIrcOptions {
  readonly cacheDirectory: string;
  readonly splits: ReadonlyArray<IrcSplit>;
  readonly force: boolean;
}

interface FetchOptions {
  readonly cacheDirectory: string;
  readonly file: IrcFile;
  readonly force: boolean;
}

const fetchFile = Effect.fn("evals.structuring.irc.fetch")(function* ({
  cacheDirectory,
  file,
  force,
}: FetchOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const client = yield* HttpClient.HttpClient;

  const target = rawPath(cacheDirectory, file.path);
  const cached = yield* fileSystem.exists(target);
  const bytes =
    cached && !force
      ? yield* fileSystem.readFile(target)
      : yield* client.execute(HttpClientRequest.get(ircFileUrl(file.path))).pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap((response) => response.arrayBuffer),
          Effect.map((buffer) => new Uint8Array(buffer)),
        );
  const actual = sha256Of(bytes);

  if (actual !== file.sha256) {
    return yield* new IrcChecksumError({ path: file.path, expected: file.sha256, actual });
  }

  yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
  yield* fileSystem.writeFile(target, bytes);

  return { path: file.path, bytes: bytes.length, cached: cached && !force };
});

const splitOf = (file: IrcFile): IrcSplit =>
  Option.getOrElse(
    Array.findFirst(IRC_SPLITS, (split) => file.path.startsWith(`data/${split}/`)),
    () => "test",
  );

const baseName = (file: IrcFile) =>
  (file.path.split("/").pop() ?? "").replace(ASCII_SUFFIX, "").replace(ANNOTATION_SUFFIX, "");

export const importIrc = Effect.fn("evals.structuring.irc.import")(function* ({
  cacheDirectory,
  splits,
  force,
}: ImportIrcOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const files = Array.filter(IRC_FILES, (file) => Array.contains(splits, splitOf(file)));
  const progress = yield* makeEvalProgress("irc import", files.length);
  const fetched = yield* Effect.forEach(files, (file) =>
    fetchFile({ cacheDirectory, file, force }).pipe(
      Effect.tap(({ cached }) => progress.step(`${file.path}${cached ? " (cached)" : ""}`)),
    ),
  );
  const asciiFiles = Array.filter(files, ({ path: filePath }) => filePath.endsWith(ASCII_SUFFIX));
  const scripts = yield* Effect.forEach(asciiFiles, (ascii) =>
    Effect.gen(function* () {
      const name = baseName(ascii);
      const split = splitOf(ascii);
      const annotationPath = ascii.path.replace(ASCII_SUFFIX, ANNOTATION_SUFFIX);
      const script = yield* convertIrcFile({
        split,
        name,
        ascii: yield* fileSystem.readFileString(rawPath(cacheDirectory, ascii.path)),
        annotation: yield* fileSystem.readFileString(rawPath(cacheDirectory, annotationPath)),
      });
      const target = path.join(scriptsDirectory(cacheDirectory, split), `${name}.json`);

      yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
      yield* fileSystem.writeFileString(
        target,
        JSON.stringify(yield* Schema.encode(ChatScriptSchema)(script).pipe(Effect.orDie)),
      );

      return {
        split,
        id: script.id,
        messages: Array.filter(script.events, ({ kind }) => kind === "message").length,
        conversations: script.conversations.length,
      };
    }),
  );

  yield* fileSystem.writeFileString(path.join(cacheDirectory, "LICENSES.md"), IRC_LICENCE);
  yield* fileSystem.writeFileString(
    path.join(cacheDirectory, "manifest.json"),
    JSON.stringify(
      { repository: IRC_REPOSITORY, commit: IRC_COMMIT, files: fetched, scripts },
      null,
      2,
    ),
  );
  yield* Console.log(
    Array.join(
      [
        `irc import: ${fetched.length} files at ${IRC_COMMIT.slice(0, 12)}, checksums verified`,
        ...Array.map(splits, (split) => {
          const converted = Array.filter(scripts, (entry) => entry.split === split);
          const messages = Array.reduce(converted, 0, (sum, entry) => sum + entry.messages);

          return `${split}: ${converted.length} scripts, ${messages} messages`;
        }),
        `cache ${cacheDirectory} (CC BY 4.0, see LICENSES.md)`,
      ],
      "\n",
    ),
  );

  return scripts;
});
