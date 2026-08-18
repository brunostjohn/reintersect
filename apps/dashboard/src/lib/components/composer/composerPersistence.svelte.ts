import type {
  ComposerEditors,
  ComposerPersistence,
  ComposerSeed,
  ResolvedComposerSource,
} from "./types";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { Schema } from "effect";
import { SavedDraftComposerPersistence } from "./savedDraftComposerPersistence.svelte";
import { WorkingComposerPersistence } from "./workingComposerPersistence.svelte";

export const getComposerSeed = (source: ResolvedComposerSource): ComposerSeed | undefined =>
  source.type === "draft"
    ? {
        title: Schema.decodeUnknownSync(JsonContentSchema)(source.draft.title),
        content: Schema.decodeUnknownSync(JsonContentSchema)(source.draft.content),
      }
    : undefined;

interface CreateComposerPersistenceOptions extends ComposerEditors {
  source: ResolvedComposerSource;
}

export const createComposerPersistence = ({
  source,
  title,
  content,
}: CreateComposerPersistenceOptions): ComposerPersistence =>
  source.type === "working"
    ? new WorkingComposerPersistence({ title, content })
    : new SavedDraftComposerPersistence({ draft: source.draft, title, content });
