import type { EditorDraftScope } from "@reintersect/zero/helpers";
import type { EditorDraftSnapshot, RemoteEditorDraft } from "./editorDraftReconcile";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { mutators, queries } from "@reintersect/zero";
import { Option, pipe, Schema } from "effect";
import { useZero, useZeroQuery } from "$lib/components/zero";

const RemoteEditorDraftRowSchema = Schema.Struct({
  targetId: Schema.String,
  content: JsonContentSchema,
  targetReplyId: Schema.NullOr(Schema.String),
  internal: Schema.NullOr(Schema.Boolean),
  updatedAt: Schema.Number,
});

const decodeRemoteRow = Schema.decodeUnknownOption(RemoteEditorDraftRowSchema);

interface EditorDraftRemoteOptions {
  readonly scope: EditorDraftScope;
  readonly targetId: () => string | null;
}

interface SaveRemoteEditorDraftOptions extends EditorDraftSnapshot {
  readonly targetId: string;
  readonly teamId: string | null;
  readonly onRejected: () => void;
}

export class EditorDraftRemote {
  readonly #scope: EditorDraftScope;
  readonly #zero = useZero();
  readonly #query;
  readonly #row: RemoteEditorDraft | undefined;
  #unconfirmed = $state(0);

  constructor({ scope, targetId }: EditorDraftRemoteOptions) {
    this.#scope = scope;
    this.#query = useZeroQuery(() => {
      const id = targetId();

      return id === null ? undefined : queries.drafts.editor({ scope, targetId: id });
    });
    this.#row = $derived(
      pipe(
        decodeRemoteRow(this.#query.current),
        Option.map(({ internal, ...row }) => ({ ...row, internal: internal ?? undefined })),
        Option.getOrUndefined,
      ),
    );
  }

  get row() {
    return this.#row;
  }

  get settled() {
    return this.#query.complete && !this.#query.stale;
  }

  get confirmed() {
    return this.#unconfirmed === 0;
  }

  save({
    targetId,
    teamId,
    content,
    targetReplyId,
    internal,
    onRejected,
  }: SaveRemoteEditorDraftOptions) {
    const mutation = this.#zero.tryMutate(
      mutators.editorDraft.save({
        scope: this.#scope,
        targetId,
        teamId,
        content,
        targetReplyId,
        ...(internal === undefined ? {} : { internal }),
      }),
    );
    if (mutation === undefined) return;

    const settle = (rejected: boolean) => {
      this.#unconfirmed -= 1;
      if (rejected) onRejected();
    };

    this.#unconfirmed += 1;
    void mutation.server.then(
      (outcome) => settle(outcome.type === "error"),
      () => settle(true),
    );
  }

  clear(targetId: string) {
    this.#zero.tryMutate(mutators.editorDraft.clear({ scope: this.#scope, targetId }));
  }
}
