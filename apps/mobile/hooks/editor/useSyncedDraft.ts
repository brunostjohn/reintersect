import type { EditorDraftScope } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { EditorDraftSnapshot, RemoteEditorDraft } from "./draftReconcile";
import type { DraftChoices } from "./syncedDraftSession";
import { useZero } from "@reintersect/database/zero/react";
import { isEmptyContent } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { mutators, queries } from "@reintersect/zero";
import { Option, pipe, Schema } from "effect";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useEnrichedComposer } from "@/hooks/editor/useEnrichedComposer";
import { useActiveMemberIds } from "@/lib/member";
import { observeMutation } from "@/lib/optimisticMutation";
import {
  draftContentFromHtml,
  draftHtml,
  EMPTY_DRAFT_CONTENT,
  editorShapedContent,
  sameDraftContent,
} from "./draftContent";
import { localDraftKey, readLocalDraft, writeLocalDraft } from "./localDraftStore";
import { SyncedDraftSession } from "./syncedDraftSession";

const RemoteEditorDraftRowSchema = Schema.Struct({
  targetId: Schema.String,
  content: JsonContentSchema,
  targetReplyId: Schema.NullOr(Schema.String),
  internal: Schema.NullOr(Schema.Boolean),
  updatedAt: Schema.Number,
});

const decodeRemoteRow = Schema.decodeUnknownOption(RemoteEditorDraftRowSchema);

const remoteDraft = (row: unknown) =>
  pipe(
    decodeRemoteRow(row),
    Option.map(({ content, internal, ...rest }) => ({
      ...rest,
      content: Option.getOrElse(editorShapedContent(content), () => content),
      internal: internal ?? undefined,
    })),
    Option.getOrUndefined,
  );

const showsContent = (html: string, content: JSONContent | null) => {
  const next = content ?? EMPTY_DRAFT_CONTENT;
  if (html === "") return isEmptyContent(next);

  return Option.exists(draftContentFromHtml(html), (shown) => sameDraftContent(shown, next));
};

interface RemoteFeed {
  readonly row: RemoteEditorDraft | undefined;
  readonly settled: boolean;
  readonly unconfirmed: number;
}

const observeRemote = (session: SyncedDraftSession, { row, settled, unconfirmed }: RemoteFeed) =>
  session.observe({ row, settled, confirmed: unconfirmed === 0 });

export interface UseSyncedDraftOptions {
  readonly scope: EditorDraftScope;
  readonly targetId: string;
  readonly teamId?: string | null;
  readonly sync?: boolean;
  readonly targetReplyId?: string | null;
  readonly internal?: boolean;
  readonly onRestoreChoices?: (choices: DraftChoices) => void;
  readonly onRestore?: () => void;
}

interface LiveDraft {
  readonly options: UseSyncedDraftOptions;
  readonly save: (snapshot: EditorDraftSnapshot, onRejected: () => void) => void;
  readonly clear: () => void;
  readonly restore: (content: JSONContent | null) => boolean;
}

export const useSyncedDraft = (options: UseSyncedDraftOptions) => {
  const { scope, targetId, teamId = null, sync = true, targetReplyId = null, internal } = options;
  const z = useZero();
  const { orgId, memberId } = useActiveMemberIds();
  const live = useRef<LiveDraft | null>(null);
  const remote = useRef<RemoteFeed>({ row: undefined, settled: false, unconfirmed: 0 });
  const [{ session, initialHtml }] = useState(() => {
    const key = localDraftKey({ orgId, memberId, scope, targetId });
    const persisted = readLocalDraft(key, Date.now());
    const draft = new SyncedDraftSession(persisted, {
      syncs: () => live.current?.options.sync !== false,
      choices: () => ({
        targetReplyId: live.current?.options.targetReplyId ?? null,
        internal: live.current?.options.internal,
      }),
      writeLocal: (next) => writeLocalDraft(key, next),
      saveRemote: (snapshot, onRejected) => live.current?.save(snapshot, onRejected),
      clearRemote: () => live.current?.clear(),
      restoreEditor: (content) => live.current?.restore(content) ?? false,
      restoreChoices: (choices) => live.current?.options.onRestoreChoices?.(choices),
    });
    const html =
      persisted === null || isEmptyContent(persisted.content)
        ? Option.none()
        : draftHtml(persisted.content);

    return { session: draft, initialHtml: Option.getOrUndefined(html) };
  });
  const latestHtml = useRef(initialHtml ?? "");
  const composer = useEnrichedComposer({
    draftHtml: initialHtml,
    onHtmlChange: (html) => {
      latestHtml.current = html;
      const content = draftContentFromHtml(html);
      if (Option.isSome(content)) session.capture(content.value);
    },
  });
  const choicesKey = `${targetReplyId}:${internal}`;
  const appliedChoices = useRef(choicesKey);

  useLayoutEffect(() => {
    live.current = {
      options,
      save: ({ content, targetReplyId: replyId, internal: internalDraft }, onRejected) => {
        const wasConfirmed = remote.current.unconfirmed === 0;
        remote.current = { ...remote.current, unconfirmed: remote.current.unconfirmed + 1 };
        if (wasConfirmed) queueMicrotask(() => observeRemote(session, remote.current));
        const outcome = observeMutation(() =>
          z.mutate(
            mutators.editorDraft.save({
              scope,
              targetId,
              teamId,
              content,
              targetReplyId: replyId,
              ...(internalDraft === undefined ? {} : { internal: internalDraft }),
            }),
          ),
        );

        void outcome.confirmed.then((saved) => {
          remote.current = { ...remote.current, unconfirmed: remote.current.unconfirmed - 1 };
          if (!saved) onRejected();
          if (remote.current.unconfirmed === 0) observeRemote(session, remote.current);
        });
      },
      clear: () => {
        observeMutation(() => z.mutate(mutators.editorDraft.clear({ scope, targetId })));
      },
      restore: (content) => {
        if (composer.ref.current === null) return false;
        if (showsContent(latestHtml.current, content)) return true;
        if (content === null || isEmptyContent(content)) {
          options.onRestore?.();
          composer.clear();
          return true;
        }

        return Option.match(draftHtml(content), {
          onNone: () => false,
          onSome: (html) => {
            options.onRestore?.();
            composer.ref.current?.setValue(html);
            return true;
          },
        });
      },
    };
  });

  useEffect(() => {
    if (!sync) {
      remote.current = { ...remote.current, row: undefined, settled: false };
      observeRemote(session, remote.current);
      return;
    }

    const view = z.materialize(queries.drafts.editor({ scope, targetId }));
    const unsubscribe = view.addListener((row, resultType) => {
      remote.current = {
        ...remote.current,
        row: remoteDraft(row),
        settled: resultType === "complete",
      };
      observeRemote(session, remote.current);
    });

    return () => {
      unsubscribe();
      view.destroy();
    };
  }, [session, z, sync, scope, targetId]);

  useEffect(() => {
    if (appliedChoices.current === choicesKey) return;

    appliedChoices.current = choicesKey;
    session.choicesChanged();
  }, [session, choicesKey]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") session.flush();
    });

    return () => {
      listener.remove();
      session.flush();
    };
  }, [session]);

  return { composer, latestHtml, sent: () => session.sent() };
};
