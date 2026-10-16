import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Option, pipe, Schema } from "effect";
import { TRY_APP_PREVIEW_TEXT_LIMIT } from "./constants";

export const answerText = (content: unknown) =>
  pipe(
    Schema.decodeUnknownOption(JsonContentSchema)(content),
    Option.map(plainTextFromContent),
    Option.getOrElse(() => ""),
    (text) => text.slice(0, TRY_APP_PREVIEW_TEXT_LIMIT),
  );
