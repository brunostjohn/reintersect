import type {
  DataContent,
  ExecutableTool,
  InferToolContext,
  InferToolInput,
  InferToolOutput,
  Tool,
  ToolExecutionOptions,
  ToolResultOutput,
} from "@ai-sdk/provider-utils";
import type {
  CodingActionableError,
  CodingEnvironmentUnavailableError,
} from "#ai/tools/coding/errors";
import { Buffer } from "node:buffer";
import { executeTool } from "@ai-sdk/provider-utils";
import {
  Array,
  Cause,
  Effect,
  Either,
  Exit,
  identity,
  Match,
  Option,
  Predicate,
  Record,
  Runtime,
  Schema,
  Stream,
} from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { environmentFailure, shellQuote } from "#services/codingWorkspaceHelpers";
import { SANDBOX_WORKSPACE_DIR } from "#services/codingWorkspaceTypes";

export const HARNESS_IMAGE_MODALITIES: ReadonlyArray<string> = ["image"];

export const HARNESS_IMAGES_DIRECTORY = `${SANDBOX_WORKSPACE_DIR}/.reintersect/harness-images`;

export const HARNESS_IMAGES_NOTE = "Open each file listed under images to look at it.";

export const HARNESS_IMAGES_UNAVAILABLE_NOTE =
  "The images could not be copied into the sandbox, so only the text above is available.";

const IMAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  "image/gif": "gif",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type ContentPart = Extract<ToolResultOutput, { type: "content" }>["value"][number];

interface SandboxImage {
  readonly mediaType: string;
  readonly bytes: Uint8Array;
}

type HarnessPart = Either.Either<SandboxImage, string>;

const dataBytes = (data: DataContent): Uint8Array =>
  Match.value(data).pipe(
    Match.when(Predicate.isString, (base64) => new Uint8Array(Buffer.from(base64, "base64"))),
    Match.orElse((binary) => new Uint8Array(binary)),
  );

const imagePart = (mediaType: string, data: DataContent): Option.Option<HarnessPart> =>
  Option.some(Either.right({ mediaType, bytes: dataBytes(data) }));

const textPart = (text: string): Option.Option<HarnessPart> => Option.some(Either.left(text));

const harnessPart = (part: ContentPart) =>
  Match.value(part).pipe(
    Match.when({ type: "text" }, ({ text }) => textPart(text)),
    Match.when({ type: "file", data: { type: "data" } }, ({ data, mediaType }) =>
      imagePart(mediaType, data.data),
    ),
    Match.when({ type: "file", data: { type: "url" } }, ({ data }) => textPart(String(data.url))),
    Match.when({ type: "image-data" }, ({ data, mediaType }) => imagePart(mediaType, data)),
    Match.when({ type: "file-data" }, ({ data, mediaType }) => imagePart(mediaType, data)),
    Match.when({ type: "image-url" }, ({ url }) => textPart(url)),
    Match.when({ type: "file-url" }, ({ url }) => textPart(url)),
    Match.orElse(() => Option.none<HarnessPart>()),
  );

const textValue = (text: string) =>
  Option.getOrElse(Schema.decodeUnknownOption(Schema.parseJson())(text), () => text);

const imageExtension = (mediaType: string) =>
  Option.getOrElse(Record.get(IMAGE_EXTENSIONS, mediaType), () => "bin");

interface SandboxImagesOptions {
  readonly toolCallId: string;
  readonly images: Array.NonEmptyReadonlyArray<SandboxImage>;
}

const writeSandboxImages = Effect.fn("ai.harness.writeSandboxImages")(function* ({
  toolCallId,
  images,
}: SandboxImagesOptions) {
  const workspace = yield* CodingWorkspace;

  const directory = yield* workspace
    .filePath({ path: HARNESS_IMAGES_DIRECTORY })
    .pipe(environmentFailure("find the folder for tool images"));
  const stem = toolCallId.replace(/[^A-Za-z0-9_-]/g, "_");
  const files = Array.map(images, ({ mediaType, bytes }, index) => ({
    path: `${directory.absolute}/${stem}-${index + 1}.${imageExtension(mediaType)}`,
    content: bytes,
  }));

  yield* directory.sandbox
    .executeCommand({ command: `mkdir -p -- ${shellQuote(directory.absolute)}` })
    .pipe(environmentFailure("prepare the folder for tool images"));
  yield* directory.sandbox
    .writeFiles(files)
    .pipe(environmentFailure("copy tool images into the sandbox"));

  return Array.map(files, ({ path }) => path);
});

interface ImageNote {
  readonly images?: ReadonlyArray<string>;
  readonly note: string;
}

const joinedNote = (result: Readonly<Record<string, unknown>>, note: string) =>
  Predicate.isString(result.note) && result.note.length > 0 ? `${result.note} ${note}` : note;

const withImageNote = (result: unknown, imageNote: ImageNote) =>
  Predicate.isRecord(result)
    ? { ...result, ...imageNote, note: joinedNote(result, imageNote.note) }
    : { result, ...imageNote };

interface ContentResultOptions {
  readonly toolCallId: string;
  readonly parts: ReadonlyArray<ContentPart>;
}

const contentResult = Effect.fn("ai.harness.sandboxImageContent")(function* ({
  toolCallId,
  parts,
}: ContentResultOptions) {
  const [texts, images] = Array.partitionMap(Array.filterMap(parts, harnessPart), identity);
  const values = Array.map(texts, textValue);
  const result = values.length === 1 ? values[0] : values;

  if (!Array.isNonEmptyReadonlyArray(images)) return result;

  const textOnly = (error: CodingActionableError | CodingEnvironmentUnavailableError) =>
    Effect.logWarning("Could not copy tool images into the sandbox", { cause: error }).pipe(
      Effect.as(withImageNote(result, { note: HARNESS_IMAGES_UNAVAILABLE_NOTE })),
    );

  return yield* writeSandboxImages({ toolCallId, images }).pipe(
    Effect.map((paths) => withImageNote(result, { images: paths, note: HARNESS_IMAGES_NOTE })),
    Effect.catchTags({
      CodingActionableError: textOnly,
      CodingEnvironmentUnavailableError: textOnly,
    }),
  );
});

export interface SandboxImageResultOptions {
  readonly toolCallId: string;
  readonly output: ToolResultOutput;
}

export const sandboxImageResult = ({ toolCallId, output }: SandboxImageResultOptions) =>
  Match.value(output).pipe(
    Match.discriminatorsExhaustive("type")({
      content: ({ value }) => contentResult({ toolCallId, parts: value }),
      json: ({ value }) => Effect.succeed<unknown>(value),
      text: ({ value }) => Effect.succeed<unknown>(value),
      "error-json": ({ value }) => Effect.succeed<unknown>({ error: value }),
      "error-text": ({ value }) => Effect.succeed(textValue(value)),
      "execution-denied": ({ reason }) => Effect.succeed<unknown>({ error: reason ?? "denied" }),
    }),
  );

interface RunSquashedOptions<A, E, R> {
  readonly runtime: Runtime.Runtime<R>;
  readonly effect: Effect.Effect<A, E, R>;
  readonly signal: AbortSignal | undefined;
}

const runSquashed = <A, E, R>({ runtime, effect, signal }: RunSquashedOptions<A, E, R>) =>
  Runtime.runPromiseExit(runtime)(effect, { signal }).then(
    Exit.match({
      onFailure: (cause) => Promise.reject(Cause.squash(cause)),
      onSuccess: identity,
    }),
  );

export interface SandboxImageAdaptOptions<TOOL extends Tool> {
  readonly toolCallId: string;
  readonly input: InferToolInput<TOOL>;
  readonly output: InferToolOutput<TOOL>;
}

export interface WithSandboxImagesOptions<TOOL extends Tool, E, R> {
  readonly tool: ExecutableTool<TOOL>;
  readonly runtime: Runtime.Runtime<R>;
  readonly adapt: (options: SandboxImageAdaptOptions<TOOL>) => Effect.Effect<unknown, E, R>;
}

export const withSandboxImages = <TOOL extends Tool, E, R>({
  tool,
  runtime,
  adapt,
}: WithSandboxImagesOptions<TOOL, E, R>) => ({
  ...tool,
  execute: (input: InferToolInput<TOOL>, options: ToolExecutionOptions<InferToolContext<TOOL>>) =>
    runSquashed({
      runtime,
      signal: options.abortSignal,
      effect: Stream.fromAsyncIterable(executeTool<TOOL>({ tool, input, options }), identity).pipe(
        Stream.orDie,
        Stream.filter((part) => part.type === "final"),
        Stream.runHead,
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.dieMessage("The tool finished without a result."),
            onSome: ({ output }) => adapt({ toolCallId: options.toolCallId, input, output }),
          }),
        ),
      ),
    }),
});
