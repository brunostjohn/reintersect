import type { ComposerMutation, PostComposerSessionOptions } from "./types";
import { onDestroy, onMount, tick } from "svelte";
import { toast } from "svelte-sonner";
import { goto } from "$app/navigation";
import { analytics } from "$lib/analytics";
import { composerState } from "$lib/components/composer/composerState.svelte";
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
    const composerIsBlank = title.isBlank && content.isBlank;
    if (intentCircleId && composerIsBlank && persistence.teamId !== intentCircleId) {
      persistence.teamId = intentCircleId;
    }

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
      toast.error("A file is still uploading. Wait for it to finish before closing.");
    }
  };

  const navigate = (destination: string): void => {
    void goto(destination).catch(() => toast.error("The conversation couldn’t be opened."));
  };

  const startSavingClose = (mutation: ComposerMutation, destination?: string): void => {
    closePending = true;
    void mutation.client.then((saved) => {
      closePending = false;
      if (!saved) {
        toast.error("The draft could not be saved. Your changes are still open.");
        return;
      }

      exitState.suppressAbandonment = true;
      options.finalizeClose(destination ? "navigated" : "dismissed");
      if (destination) navigate(destination);
      void mutation.server.then((settled) => {
        if (settled) return;

        toast.error("Your latest changes weren’t saved.", {
          description: "The rest of your draft is safe.",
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
      toast.error("Something went wrong while saving the draft.", {
        description: "Your work is still here. Please try again.",
      });
      return;
    }

    exitState.suppressAbandonment = true;
    promptOpen = false;
    options.finalizeClose("dismissed");
    void mutation.server.then((saved) => {
      if (saved) return;

      toast.error("This draft couldn’t be saved.", {
        description: "Your work is still available in the composer.",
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
