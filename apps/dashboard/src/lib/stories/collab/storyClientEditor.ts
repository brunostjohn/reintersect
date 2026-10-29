import type { Editor } from "@tiptap/core";
import { schemaFingerprint } from "@reintersect/story-doc";
import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
import { STORY_REQUIRED_EDITOR_GUARDS } from "@reintersect/tiptap/isomorphic/story/attrs";
import { storyEditorGuards } from "@reintersect/tiptap-svelte";
import { getSchema } from "@tiptap/core";
import { Effect } from "effect";

const storySchemaFingerprint = Effect.runSync(
  Effect.cached(
    Effect.sync(() => schemaFingerprint(getSchema(getBaseExtensions({ type: "story" })))),
  ),
);

export const storyClientEditor = (editor: Editor | null) =>
  Effect.map(storySchemaFingerprint, (fingerprint) => ({
    schemaFingerprint: fingerprint,
    editorGuards: editor === null ? STORY_REQUIRED_EDITOR_GUARDS : storyEditorGuards(editor),
  }));
