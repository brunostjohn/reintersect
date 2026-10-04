import type { ZeroMutationServerOutcome } from "@reintersect/zero-svelte";
import type { JSONContent } from "@tiptap/core";
import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";

interface ReplyResolutionOptions {
  readonly resolving: () => boolean;
  readonly clearResolve: () => void;
  readonly onConfirmSend: () => void;
}

export const useReplyResolution = (options: ReplyResolutionOptions) => {
  const decisions = usePostDecisionState();

  let sending = $state(false);
  let dialogOpen = $state(false);
  let replyId = $state<string | null>(null);

  const start = async (id: string) => {
    const started = await decisions.resolve(
      { mode: "reply_and_resolve", replyId: id },
      "reply_and_resolve",
    );
    if (!started) {
      dialogOpen = true;
      return false;
    }

    replyId = null;
    options.clearResolve();
    return true;
  };

  return {
    get enabled() {
      return decisions.enabled;
    },
    get sending() {
      return sending;
    },
    get dialogOpen() {
      return dialogOpen;
    },
    get intent() {
      return replyId === null ? "update" : "reply_and_resolve";
    },
    setDialogOpen: (open: boolean) => {
      dialogOpen = open;
    },
    beginSend: () => {
      sending = decisions.enabled && options.resolving();
      return sending;
    },
    failSend: () => {
      sending = false;
    },
    settleSend: async (outcome: ZeroMutationServerOutcome, id: string) => {
      try {
        if (outcome.type !== "success") return;
        replyId = id;
        if (await start(id)) dialogOpen = false;
      } finally {
        sending = false;
      }
    },
    holdForDecisionUpdate: () => {
      if (!(decisions.enabled && options.resolving() && decisions.decided)) return false;

      dialogOpen = true;
      return true;
    },
    confirm: (_resolutionNote?: JSONContent) => {
      if (replyId !== null) return start(replyId);
      options.onConfirmSend();
      return false;
    },
    handleOpenChange: (open: boolean) => {
      if (open || replyId === null) return;

      replyId = null;
      options.clearResolve();
    },
  };
};
