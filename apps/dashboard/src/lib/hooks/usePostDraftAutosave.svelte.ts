import type { TiptapController } from "@reintersect/tiptap/svelte";
import { getDocStatus } from "@reintersect/tiptap/svelte";
import { mutators } from "@reintersect/zero";
import { Duration } from "effect";
import { watch } from "runed";
import { onDestroy } from "svelte";
import { useZero } from "$lib/components/zero";

const POST_DRAFT_AUTOSAVE_DEBOUNCE = Duration.millis(750);

export type PostDraftSaveStatus = "clean" | "dirty" | "saving" | "saved" | "error";

interface PostDraftAutosaveOptions {
  draftId: string;
  title: TiptapController;
  content: TiptapController;
  teamId: () => string | null;
}

interface PostDraftMutation {
  client: Promise<boolean>;
  server: Promise<boolean>;
}

class PostDraftAutosaveSession {
  #options: PostDraftAutosaveOptions;
  #zero: ReturnType<typeof useZero>;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #dirty = $state(false);
  #status = $state<PostDraftSaveStatus>("clean");
  #terminal = false;
  #revision = 0;

  constructor(options: PostDraftAutosaveOptions) {
    this.#options = options;
    this.#zero = useZero();

    const markChanged = () => this.markChanged();
    options.title.editor.on("update", markChanged);
    options.content.editor.on("update", markChanged);
    onDestroy(() => {
      options.title.editor.off("update", markChanged);
      options.content.editor.off("update", markChanged);
      this.#clearTimer();
    });

    watch(
      options.teamId,
      (teamId, previousTeamId) => {
        if (teamId !== previousTeamId) this.markChanged();
      },
      { lazy: true },
    );
  }

  get status(): PostDraftSaveStatus {
    return this.#status;
  }

  get isSettled(): boolean {
    return !this.#dirty && this.#status !== "saving" && this.#status !== "error";
  }

  get isEmpty(): boolean {
    return this.#options.title.isBlank && this.#options.content.isBlank;
  }

  get hasUnresolvedUploads(): boolean {
    return getDocStatus(this.#options.content.editor.state.doc).hasPlaceholder;
  }

  markChanged(): void {
    if (this.#terminal) return;

    this.#dirty = true;
    if (this.#status !== "saving") this.#status = "dirty";
    this.#clearTimer();
    this.#timer = setTimeout(
      () => void this.#flushTimed(),
      Duration.toMillis(POST_DRAFT_AUTOSAVE_DEBOUNCE),
    );
  }

  finishForClose(): PostDraftMutation {
    this.#clearTimer();
    if (this.#terminal) {
      return { client: Promise.resolve(true), server: Promise.resolve(true) };
    }
    if (this.hasUnresolvedUploads) {
      this.#status = "error";
      return { client: Promise.resolve(false), server: Promise.resolve(true) };
    }
    return this.isEmpty ? this.#deleteDraft() : this.#saveSnapshot();
  }

  enterPublishTerminal(): void {
    this.#clearTimer();
    this.#terminal = true;
  }

  resumeAfterFailedPublish(): void {
    if (!this.#terminal) return;

    this.#terminal = false;
    this.markChanged();
  }

  #clearTimer(): void {
    if (this.#timer === null) return;

    clearTimeout(this.#timer);
    this.#timer = null;
  }

  async #flushTimed(): Promise<void> {
    if (this.#terminal || this.isEmpty || this.hasUnresolvedUploads) return;

    await this.#saveSnapshot().client;
  }

  #saveSnapshot(): PostDraftMutation {
    if (this.#terminal) {
      return { client: Promise.resolve(true), server: Promise.resolve(true) };
    }

    const revision = ++this.#revision;
    this.#dirty = false;
    this.#status = "saving";

    const { client, server } = this.#zero.mutate(
      mutators.postDraft.save({
        id: this.#options.draftId,
        title: this.#options.title.getJSON(),
        content: this.#options.content.getJSON(),
        teamId: this.#options.teamId(),
        updatedAt: Date.now(),
      }),
    );
    const clientAcceptance = client
      .catch((error) => ({ type: "error" as const, error }))
      .then((result) => {
        if (result.type !== "error") return true;

        if (revision === this.#revision) {
          this.#dirty = true;
          this.#status = "error";
        }
        return false;
      });
    const serverSettlement = server
      .catch((error) => ({ type: "error" as const, error }))
      .then((result) => {
        if (revision !== this.#revision) return result.type !== "error";

        if (result.type === "error") {
          this.#dirty = true;
          this.#status = "error";
          return false;
        }

        if (!this.#dirty) this.#status = "saved";
        return true;
      });

    return { client: clientAcceptance, server: serverSettlement };
  }

  #deleteDraft(): PostDraftMutation {
    if (this.#terminal) {
      return { client: Promise.resolve(true), server: Promise.resolve(true) };
    }

    const revision = ++this.#revision;
    this.#status = "saving";
    const { client, server } = this.#zero.mutate(
      mutators.postDraft.delete({ id: this.#options.draftId }),
    );
    const clientAcceptance = client
      .catch((error) => ({ type: "error" as const, error }))
      .then((result) => {
        if (result.type !== "error") return true;

        if (revision === this.#revision) this.#status = "error";
        return false;
      });
    const serverSettlement = server
      .catch((error) => ({ type: "error" as const, error }))
      .then((result) => {
        if (revision !== this.#revision) return result.type !== "error";

        if (result.type === "error") {
          this.#status = "error";
          return false;
        }

        this.#terminal = true;
        return true;
      });

    return { client: clientAcceptance, server: serverSettlement };
  }
}

export const usePostDraftAutosave = (options: PostDraftAutosaveOptions): PostDraftAutosaveSession =>
  new PostDraftAutosaveSession(options);
