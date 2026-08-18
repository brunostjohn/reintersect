import type { TiptapController } from "@reintersect/tiptap/svelte";
import type { JSONContent } from "@tiptap/core";
import type { PendingDocument } from "$lib/hooks/draftDebounce";
import { createId } from "@paralleldrive/cuid2";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";
import { PersistedState, watch } from "runed";
import { onDestroy } from "svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { DraftDebouncer } from "$lib/hooks/draftDebounce";

const LocalPostCompositionSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.NullOr(JsonContentSchema),
  content: Schema.NullOr(JsonContentSchema),
  teamId: Schema.NullOr(Schema.String),
  updatedAt: Schema.Number,
});

export type LocalPostComposition = typeof LocalPostCompositionSchema.Type;

interface LocalPostCompositionOptions {
  title: TiptapController;
  content: TiptapController;
}

interface CompositionScope {
  orgId: string;
  memberId: string;
}

const aggregateStorageKey = ({ orgId, memberId }: CompositionScope) =>
  `drafts::${orgId}::${memberId}::composer::post`;

const legacyStorageKeys = ({ orgId, memberId }: CompositionScope) => ({
  title: `drafts::${orgId}::${memberId}::composer::title`,
  content: `drafts::${orgId}::${memberId}::composer::content`,
  teamId: `drafts::${orgId}::${memberId}::composer::selectedCircleId`,
});

const readLegacyValue = <A>(key: string, schema: Schema.Schema<A>): A | null => {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;

  return Option.getOrNull(Schema.decodeUnknownOption(Schema.parseJson(schema))(raw));
};

const freshComposition = (): LocalPostComposition => ({
  id: createId(),
  title: null,
  content: null,
  teamId: null,
  updatedAt: Date.now(),
});

const migrateLegacyComposition = (scope: CompositionScope): void => {
  if (localStorage.getItem(aggregateStorageKey(scope)) !== null) return;

  const legacy = legacyStorageKeys(scope);
  const title = readLegacyValue(legacy.title, JsonContentSchema);
  const content = readLegacyValue(legacy.content, JsonContentSchema);
  const teamId = readLegacyValue(legacy.teamId, Schema.String);
  if (title === null && content === null && teamId === null) return;

  const migrated: LocalPostComposition = {
    id: createId(),
    title,
    content,
    teamId,
    updatedAt: Date.now(),
  };
  localStorage.setItem(aggregateStorageKey(scope), JSON.stringify(migrated));
  localStorage.removeItem(legacy.title);
  localStorage.removeItem(legacy.content);
  localStorage.removeItem(legacy.teamId);
};

const decodeComposition = Schema.decodeUnknownOption(Schema.parseJson(LocalPostCompositionSchema));

const compositionSerializer = {
  serialize: JSON.stringify,
  deserialize: (raw: string): LocalPostComposition =>
    Option.getOrElse(decodeComposition(raw), freshComposition),
};

const openScope = (scope: CompositionScope): PersistedState<LocalPostComposition> => {
  migrateLegacyComposition(scope);
  return new PersistedState(aggregateStorageKey(scope), freshComposition(), {
    serializer: compositionSerializer,
    window,
  });
};

class LocalPostCompositionState {
  #title: TiptapController;
  #content: TiptapController;
  #persisted: PersistedState<LocalPostComposition>;
  #pendingTitle: PendingDocument | null = null;
  #pendingContent: PendingDocument | null = null;
  #debouncer = new DraftDebouncer(() => {
    this.#patch({
      ...(this.#pendingTitle === null ? {} : { title: this.#pendingTitle.toJSON() }),
      ...(this.#pendingContent === null ? {} : { content: this.#pendingContent.toJSON() }),
    });
    this.#pendingTitle = null;
    this.#pendingContent = null;
  });

  constructor(options: LocalPostCompositionOptions) {
    const auth = useAuthContext();
    this.#title = options.title;
    this.#content = options.content;
    this.#persisted = openScope({ orgId: auth.orgId, memberId: auth.memberId });
    this.#restoreEditors();

    const captureTitle = () => {
      this.#pendingTitle = this.#title.editor.state.doc;
      this.#debouncer.markChanged();
    };
    const captureContent = () => {
      this.#pendingContent = this.#content.editor.state.doc;
      this.#debouncer.markChanged();
    };
    this.#title.editor.on("update", captureTitle);
    this.#content.editor.on("update", captureContent);
    onDestroy(() => {
      this.#title.editor.off("update", captureTitle);
      this.#content.editor.off("update", captureContent);
      this.#debouncer.flushNow();
    });

    watch(
      [() => auth.orgId, () => auth.memberId],
      ([orgId, memberId], previous) => {
        if (orgId === previous[0] && memberId === previous[1]) return;

        this.#debouncer.flushNow();
        this.#persisted = openScope({ orgId, memberId });
        this.#restoreEditors();
      },
      { lazy: true },
    );
  }

  #restoreEditors(): void {
    this.#title.restoreContent(this.#persisted.current.title);
    this.#content.restoreContent(this.#persisted.current.content);
  }

  #patch(changes: Partial<LocalPostComposition>): LocalPostComposition {
    const next = { ...this.#persisted.current, ...changes, updatedAt: Date.now() };
    this.#persisted.current = next;
    return next;
  }

  get id(): string {
    return this.#persisted.current.id;
  }

  get teamId(): string | null {
    return this.#persisted.current.teamId;
  }

  set teamId(teamId: string | null) {
    this.#patch({ teamId });
  }

  captureSavePoint(title: JSONContent, content: JSONContent): LocalPostComposition {
    this.#debouncer.discard();
    this.#pendingTitle = null;
    this.#pendingContent = null;
    return this.#patch({ title, content });
  }

  resetIfUnchanged(savePoint: LocalPostComposition): void {
    if (this.#pendingTitle !== null || this.#pendingContent !== null) return;

    const { current } = this.#persisted;
    if (compositionSerializer.serialize(current) !== compositionSerializer.serialize(savePoint))
      return;

    this.reset();
  }

  discardIfUnchanged(savePoint: LocalPostComposition): void {
    if (this.#pendingTitle !== null || this.#pendingContent !== null) return;

    const { current } = this.#persisted;
    if (compositionSerializer.serialize(current) !== compositionSerializer.serialize(savePoint))
      return;

    this.#discard();
  }

  restoreIfUnchanged(expected: LocalPostComposition, restored: LocalPostComposition): boolean {
    if (this.#pendingTitle !== null || this.#pendingContent !== null) return false;

    const { current } = this.#persisted;
    if (compositionSerializer.serialize(current) !== compositionSerializer.serialize(expected))
      return false;

    this.#persisted.current = restored;
    return true;
  }

  reset(): LocalPostComposition {
    this.#title.clear();
    this.#content.clear();
    return this.rotate();
  }

  rotate(): LocalPostComposition {
    return this.#discard();
  }

  #discard(): LocalPostComposition {
    this.#debouncer.discard();
    this.#pendingTitle = null;
    this.#pendingContent = null;
    return this.#patch({ ...freshComposition(), teamId: this.#persisted.current.teamId });
  }
}

export const useLocalPostComposition = (
  options: LocalPostCompositionOptions,
): LocalPostCompositionState => new LocalPostCompositionState(options);
