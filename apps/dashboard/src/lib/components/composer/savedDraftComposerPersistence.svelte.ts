import type { TiptapController } from "@reintersect/tiptap-svelte";
import type {
  CloseDecision,
  ComposerPersistence,
  ComposerPublicationAttempt,
  SavedDraftRow,
} from "./types";
import { usePostDraftAutosave } from "$lib/hooks/usePostDraftAutosave.svelte";

interface SavedDraftComposerPersistenceOptions {
  draft: SavedDraftRow;
  title: TiptapController;
  content: TiptapController;
}

export class SavedDraftComposerPersistence implements ComposerPersistence {
  readonly capturesAbandonment = false;
  readonly #draftId: string;
  readonly #autosave: ReturnType<typeof usePostDraftAutosave>;
  #teamId = $state<string | null>(null);

  constructor(options: SavedDraftComposerPersistenceOptions) {
    this.#draftId = options.draft.id;
    this.#teamId = options.draft.teamId;
    this.#autosave = usePostDraftAutosave({
      draftId: options.draft.id,
      title: options.title,
      content: options.content,
      teamId: () => this.#teamId,
    });
  }

  get teamId() {
    return this.#teamId;
  }

  set teamId(teamId: string | null) {
    this.#teamId = teamId;
  }

  get hasUnresolvedUploads() {
    return this.#autosave.hasUnresolvedUploads;
  }

  get publicationDraftId() {
    return this.#draftId;
  }

  requestClose(_intent: "explicit" | "passive"): CloseDecision {
    if (this.#autosave.hasUnresolvedUploads) return { type: "blocked", reason: "uploading" };
    if (this.#autosave.isSettled && !this.#autosave.isEmpty) return { type: "close" };

    return { type: "saving", mutation: this.#autosave.finishForClose() };
  }

  beginPublish(): ComposerPublicationAttempt {
    this.#autosave.enterPublishTerminal();

    return {
      settleClient: (outcome) => {
        if (outcome === "rejected") this.#autosave.resumeAfterFailedPublish();
      },
      settleServer: (settlement) =>
        settlement.outcome === "rejected" && settlement.onOptimisticPath
          ? ({ type: "draft", draftId: this.#draftId } as const)
          : null,
    };
  }
}
