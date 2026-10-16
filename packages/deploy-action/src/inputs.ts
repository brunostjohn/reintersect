import type { ActionInputs } from "./types";
import { Path } from "@effect/platform";
import { Effect, Schema } from "effect";
import { DeployInputInvalidError } from "./errors";
import { ActionToolkit } from "./services";

const APP_ID_MAX_LENGTH = 128;

const AppIdSchema = Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(APP_ID_MAX_LENGTH));

const PreviewModeSchema = Schema.Lowercase.pipe(
  Schema.compose(Schema.Literal("auto", "true", "false")),
);

const CommentSchema = Schema.Lowercase.pipe(
  Schema.compose(Schema.Literal("true", "false")),
  Schema.transform(Schema.Boolean, {
    strict: true,
    decode: (value) => value === "true",
    encode: (value) => (value ? "true" : "false"),
  }),
);

const ApiOriginSchema = Schema.Trim.pipe(
  Schema.compose(Schema.URL),
  Schema.filter((url) => url.protocol === "https:" && url.username === "" && url.password === ""),
  Schema.transform(Schema.String, {
    strict: true,
    decode: (url) => url.origin,
    encode: (origin) => new URL(origin),
  }),
);

export const readInputs = Effect.gen(function* () {
  const toolkit = yield* ActionToolkit;
  const path = yield* Path.Path;

  const decodeInput = <A>(
    name: DeployInputInvalidError["input"],
    schema: Schema.Schema<A, string>,
  ) =>
    toolkit.input(name).pipe(
      Effect.flatMap(Schema.decode(schema)),
      Effect.mapError(() => new DeployInputInvalidError({ input: name })),
    );

  const appId = yield* decodeInput("app-id", AppIdSchema);
  const preview = yield* decodeInput("preview", PreviewModeSchema);
  const baseUrl = yield* decodeInput("base-url", ApiOriginSchema);
  const comment = yield* decodeInput("comment", CommentSchema);
  const workingDirectory = yield* toolkit.input("working-directory");

  return {
    appId,
    preview,
    baseUrl,
    comment,
    directory: path.resolve(toolkit.context.workspace, workingDirectory),
  } satisfies ActionInputs;
});
