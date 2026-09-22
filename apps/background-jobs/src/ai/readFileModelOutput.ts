import type { Tool } from "@effect/ai";
import type { ReadFile } from "#ai/tools/coding/tools";
import { sandboxFileModelOutput } from "./sandboxFileModelOutput";

interface ReadFileModelOutputOptions {
  readonly input: Tool.Parameters<typeof ReadFile>;
  readonly output: Tool.SuccessEncoded<typeof ReadFile>;
  readonly inputModalities: ReadonlyArray<string>;
}

export const readFileModelOutput = ({
  input,
  output,
  inputModalities,
}: ReadFileModelOutputOptions) =>
  sandboxFileModelOutput({
    path: input.path,
    mediaType: output.mediaType,
    filename: input.path.split("/").at(-1),
    json: output,
    inputModalities,
    bytes: output.bytes,
  });
