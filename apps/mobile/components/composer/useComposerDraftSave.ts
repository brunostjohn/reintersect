import type { MutatorResult } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { getContentStatus } from "@reintersect/tiptap/isomorphic";
import { mutators } from "@reintersect/zero";
import * as Sentry from "@sentry/react-native";
import { useRef, useState } from "react";
import { showToast } from "@/lib/toast";

export interface ComposerDraftSnapshot {
  readonly title: string;
  readonly bodyHtml: string | undefined;
}

export interface ComposerDraftContent {
  readonly title: JSONContent;
  readonly content: JSONContent;
  readonly teamId: string | null;
  readonly snapshot: ComposerDraftSnapshot;
}

const isBlankDraft = ({ title, content }: ComposerDraftContent) =>
  getContentStatus(title).isEmpty && getContentStatus(content).isEmpty;

const reportDraftSaveFailure = (error: unknown) => {
  Sentry.captureException(error);
  showToast({
    detail: m.composer_save_draft_failed_description(),
    kind: "error",
    title: m.composer_save_draft_failed(),
  });
};

const settleMutation = async ({ client, server }: MutatorResult) => {
  const clientResult = await client;
  if (clientResult.type === "error") throw new Error(clientResult.error.message);
  void server.then((serverResult) => {
    if (serverResult.type === "error")
      reportDraftSaveFailure(new Error(serverResult.error.message));
  }, reportDraftSaveFailure);
};

export interface UseComposerDraftSaveOptions {
  readonly draftId: string | undefined;
  readonly blocked: boolean;
  readonly isCurrentOwner: () => boolean;
  readonly getRevision: () => number;
  readonly readContent: () => Promise<ComposerDraftContent | null>;
  readonly onSaved: (snapshot: ComposerDraftSnapshot) => void;
}

export const useComposerDraftSave = ({
  draftId,
  blocked,
  isCurrentOwner,
  getRevision,
  readContent,
  onSaved,
}: UseComposerDraftSaveOptions) => {
  const z = useZero();
  const draftIdRef = useRef(draftId ?? createId());
  const [persisted, setPersisted] = useState(draftId !== undefined);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const commit = async () => {
    const draft = await readContent();
    if (!isCurrentOwner()) return false;
    if (!draft) throw new Error("Could not read native editor content");
    const revision = getRevision();
    if (isBlankDraft(draft)) return true;

    const args = {
      content: draft.content,
      id: draftIdRef.current,
      teamId: draft.teamId,
      title: draft.title,
      updatedAt: Date.now(),
    };
    await settleMutation(
      z.mutate(persisted ? mutators.postDraft.save(args) : mutators.postDraft.promote(args)),
    );

    if (!isCurrentOwner()) return false;
    setPersisted(true);
    if (revision !== getRevision()) return false;
    onSaved(draft.snapshot);
    return true;
  };

  const save = async () => {
    if (blocked || savingRef.current || !isCurrentOwner()) return false;
    savingRef.current = true;
    setSaving(true);

    try {
      return await commit();
    } catch (error) {
      if (!isCurrentOwner()) return false;
      reportDraftSaveFailure(error);
      return false;
    } finally {
      savingRef.current = false;
      if (isCurrentOwner()) setSaving(false);
    }
  };

  return { publishedDraftId: persisted ? draftIdRef.current : undefined, save, saving };
};
