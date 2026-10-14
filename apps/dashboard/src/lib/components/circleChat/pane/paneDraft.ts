import type { DraftKeyParts } from "$lib/hooks/localEditorDraftStore";
import { isEmptyContent, JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { Option, pipe, Schema } from "effect";
import { draftKey } from "$lib/hooks/localEditorDraftStore";

const decodeStoredDraft = Schema.decodeUnknownOption(
  Schema.parseJson(Schema.Struct({ content: JsonContentSchema })),
);

const readStorage = Option.liftThrowable((key: string) => localStorage.getItem(key));

export const hasPaneDraft = (parts: DraftKeyParts) =>
  pipe(
    readStorage(draftKey("circleChatPane", parts)),
    Option.flatMap(Option.fromNullable),
    Option.flatMap(decodeStoredDraft),
    Option.exists(({ content }) => !isEmptyContent(content)),
  );
