import type { ComposerMutation, PostComposerSessionOptions } from "./types";
import { m } from "@reintersect/copy/messages";
import { onDestroy, onMount, tick } from "svelte";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { analytics } from "$lib/analytics";
import { composerState } from "$lib/components/composer/composerState.svelte";
import { seedComposerContent } from "./composerSeed";
import { usePostComposerPublication } from "./usePostComposerPublication.svelte";

export const usePostComposerSession = (options: PostComposerSessionOptions) => {
  let promptOpen = $state(false);
  let closePending = $state(false);
  const exitState = { suppressAbandonment: false };
  const publication = usePostComposerPublication({
    title: options.title,
    content: options.content,
    persistence: options.persistence,
    selectedCircle: options.selectedCircle,
    similarSearchOutcome: options.similarSearchOutcome,
    onClientAccepted: () => {
      exitState.suppressAbandonment = true;
      options.finalizeClose("posted");
    },
  });

  const runInitTasks = async (): Promise<void> => {
    await tick();

    const { title, content, persistence } = options;
    const intentCircleId = composerState.takePendingCircleId();
    const seedContent = composerState.takePendingContent();
    const composerIsBlank = title.isBlank && content.isBlank;
    if (intentCircleId && composerIsBlank && persistence.teamId !== intentCircleId) {
      persistence.teamId = intentCircleId;
    }
    if (seedContent) seedComposerContent({ content, seed: seedContent, blank: composerIsBlank });

    if (!options.autoFocus) return;

    if (options.selectedCircle() && !title.isBlank) {
      content.focus();
      return;
    }
    if (options.selectedCircle() && title.isBlank) {
      title.focus();
      return;
    }

    options.focusCircleSelector();
  };

  onMount(() => void runInitTasks());
  onDestroy(() => {
    const interacted = !(options.title.isBlank && options.content.isBlank);
    if (
      options.persistence.capturesAbandonment &&
      interacted &&
      !(exitState.suppressAbandonment || publication.pending)
    ) {
      analytics.capture("composer_abandoned", {
        target_circle_id: options.selectedCircle()?.id,
      });
    }
  });

  const showBlockedClose = (reason: "saving" | "uploading"): void => {
    if (reason === "uploading") {
      toast.error(m.composer_close_blocked_uploading());
    }
  };

  const navigate = (destination: string): void => {
    void goto(destination).catch(() => toast.error(m.composer_open_conversation_failed()));
  };

  const startSavingClose = (mutation: ComposerMutation, destination?: string): void => {
    closePending = true;
    void mutation.client.then((saved) => {
      closePending = false;
      if (!saved) {
        toast.error(m.composer_close_save_failed());
        return;
      }

      exitState.suppressAbandonment = true;
      options.finalizeClose(destination ? "navigated" : "dismissed");
      if (destination) navigate(destination);
      void mutation.server.then((settled) => {
        if (settled) return;

        toast.error(m.composer_latest_changes_not_saved(), {
          description: m.composer_latest_changes_not_saved_description(),
        });
      });
    });
  };

  const requestClose = (intent: "explicit" | "passive" = "explicit"): boolean => {
    if (closePending || publication.pending) return false;

    const decision = options.persistence.requestClose(intent);
    switch (decision.type) {
      case "close":
        return true;
      case "confirm":
        promptOpen = true;
        return false;
      case "saving":
        startSavingClose(decision.mutation);
        return false;
      case "blocked":
        if (intent === "explicit") showBlockedClose(decision.reason);
        return false;
    }
  };

  const saveDraft = async (): Promise<void> => {
    const mutation = options.persistence.saveAsDraft?.save();
    if (!mutation) return;

    if (!(await mutation.client)) {
      toast.error(m.composer_save_draft_failed(), {
        description: m.composer_save_draft_failed_description(),
      });
      return;
    }

    exitState.suppressAbandonment = true;
    promptOpen = false;
    options.finalizeClose("dismissed");
    void mutation.server.then((saved) => {
      if (saved) return;

      toast.error(m.composer_save_draft_server_failed(), {
        description: m.composer_save_draft_server_failed_description(),
      });
    });
  };

  const discard = (): void => {
    const { saveAsDraft } = options.persistence;
    if (!saveAsDraft) return;

    exitState.suppressAbandonment = true;
    saveAsDraft.discard();
    promptOpen = false;
    options.finalizeClose("dismissed");
  };

  const keepEditing = (): void => {
    promptOpen = false;
    void tick().then(() => options.content.focus());
  };

  const openSimilarConversation = (event: MouseEvent): void => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !(event.currentTarget instanceof HTMLAnchorElement)
    )
      return;

    event.preventDefault();
    if (closePending || publication.pending) return;

    const decision = options.persistence.requestClose("passive");
    if (decision.type === "close") {
      exitState.suppressAbandonment = true;
      options.finalizeClose("navigated");
      navigate(event.currentTarget.href);
      return;
    }
    if (decision.type === "saving") {
      startSavingClose(decision.mutation, event.currentTarget.href);
      return;
    }
    if (decision.type === "blocked") showBlockedClose(decision.reason);
  };

  return {
    get primaryPending() {
      return publication.pending;
    },
    get promptOpen() {
      return promptOpen;
    },
    set promptOpen(open: boolean) {
      promptOpen = open;
    },
    submit: publication.submit,
    requestClose,
    saveDraft,
    discard,
    keepEditing,
    openSimilarConversation,
  };
};
