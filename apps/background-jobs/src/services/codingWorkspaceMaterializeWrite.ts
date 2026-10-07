import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { shellQuote } from "./codingWorkspaceHelpers";
import {
  ATTACHMENTS_FOLDER,
  MANIFEST_NAME,
  STATE_NAME,
  THUMBNAIL_SUFFIX,
} from "./codingWorkspaceMaterializeNames";

const STATE_PATH = `${ATTACHMENTS_FOLDER}/${STATE_NAME}`;
const MANIFEST_PATH = `${ATTACHMENTS_FOLDER}/${MANIFEST_NAME}`;

const MaterializedEntry = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  textPath: Schema.NullOr(Schema.String),
  thumbnailPath: Schema.NullOr(Schema.String),
});

const MaterializedState = Schema.Struct({
  entries: Schema.Array(MaterializedEntry),
  manifestDigest: Schema.String,
});

export type MaterializedEntry = typeof MaterializedEntry.Type;

export type MaterializedState = typeof MaterializedState.Type;

const EMPTY_STATE: MaterializedState = { entries: [], manifestDigest: "" };

export class CodingWorkspaceMaterializeError extends Schema.TaggedError<CodingWorkspaceMaterializeError>()(
  "CodingWorkspaceMaterializeError",
  { message: Schema.String },
) {}

export interface MaterializedText {
  readonly id: string;
  readonly path: string;
  readonly content: string;
}

export interface MaterializedThumbnail {
  readonly id: string;
  readonly path: string;
  readonly content: Uint8Array;
}

export interface WriteMaterializedOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly removed: ReadonlyArray<MaterializedEntry>;
  readonly texts: ReadonlyArray<MaterializedText>;
  readonly thumbnails: ReadonlyArray<MaterializedThumbnail>;
  readonly manifest: string;
  readonly state: MaterializedState;
}

export const readMaterializedState = (sandbox: VercelSandboxInstance) =>
  sandbox.readFile({ path: STATE_PATH }).pipe(
    Effect.map((content) =>
      Schema.decodeUnknownOption(Schema.parseJson(MaterializedState))(content).pipe(
        Option.getOrElse(() => EMPTY_STATE),
      ),
    ),
    Effect.catchTag("VercelSandboxFileNotFoundError", () => Effect.succeed(EMPTY_STATE)),
  );

export const ensureEmptyFolder = Effect.fn("codingWorkspaceMaterialize.ensureEmptyFolder")(
  function* (sandbox: VercelSandboxInstance) {
    const manifest = shellQuote(MANIFEST_PATH);
    const result = yield* sandbox.executeCommand({
      command: `mkdir -p -- ${shellQuote(ATTACHMENTS_FOLDER)} && { [ -e ${manifest} ] || printf '[]\\n' > ${manifest}; }`,
    });

    if (result.exitCode !== 0) {
      return yield* new CodingWorkspaceMaterializeError({
        message: "The attachments folder could not be prepared.",
      });
    }
  },
);

const pruneRemoved = Effect.fn("codingWorkspaceMaterialize.pruneRemoved")(function* (
  removed: ReadonlyArray<MaterializedEntry>,
  sandbox: VercelSandboxInstance,
) {
  if (removed.length === 0) return;

  const paths = Array.flatMap(removed, ({ name }) =>
    Array.map([name, `${name}.txt`, `${name}.pages`, `${name}${THUMBNAIL_SUFFIX}`], (path) =>
      shellQuote(`${ATTACHMENTS_FOLDER}/${path}`),
    ),
  );
  const result = yield* sandbox.executeCommand({ command: `rm -rf -- ${Array.join(paths, " ")}` });

  if (result.exitCode !== 0) {
    return yield* new CodingWorkspaceMaterializeError({
      message: "Removed attachments could not be cleared from the sandbox.",
    });
  }
});

export const writeMaterialized = Effect.fn("codingWorkspaceMaterialize.write")(function* ({
  sandbox,
  removed,
  texts,
  thumbnails,
  manifest,
  state,
}: WriteMaterializedOptions) {
  const sidecars = Array.map([...texts, ...thumbnails], ({ path, content }) => ({ path, content }));

  yield* pruneRemoved(removed, sandbox);
  yield* sandbox.writeFiles(sidecars).pipe(Effect.when(() => sidecars.length > 0));
  yield* sandbox.writeFiles([{ path: MANIFEST_PATH, content: manifest }]);
  yield* sandbox.writeFiles([{ path: STATE_PATH, content: JSON.stringify(state) }]);
});
