import type { EditorDerivedRef, TiptapController } from "@reintersect/tiptap-svelte";
import type { LocalPostComposition } from "$lib/hooks/useLocalPostComposition.svelte";
import type {
  CloseDecision,
  ComposerMutation,
  ComposerPersistence,
  ComposerPublicationAttempt,
  SaveAsDraftCapability,
} from "./types";
import { getDocStatus } from "@reintersect/tiptap-svelte";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { useLocalPostComposition } from "$lib/hooks/useLocalPostComposition.svelte";

interface WorkingComposerPersistenceOptions {
  title: TiptapController;
  content: TiptapController;
}

export class WorkingComposerPersistence implements ComposerPersistence, SaveAsDraftCapability {
  readonly capturesAbandonment = true;
  readonly publicationDraftId = undefined;
  readonly saveAsDraft = this;
  readonly #title: TiptapController;
  readonly #content: TiptapController;
  readonly #contentStatus: EditorDerivedRef<ReturnType<typeof getDocStatus>>;
  readonly #zero: ReturnType<typeof useZero>;
  readonly #composition: ReturnType<typeof useLocalPostComposition>;
  #saving = $state(false);

  constructor(options: WorkingComposerPersistenceOptions) {
    this.#zero = useZero();
    this.#title = options.title;
    this.#content = options.content;
    this.#contentStatus = options.content.derived((editor) => getDocStatus(editor.state.doc));
    this.#composition = useLocalPostComposition({ title: options.title, content: options.content });
  }

  get teamId() {
    return this.#composition.teamId;
  }

  set teamId(teamId: string | null) {
    this.#composition.teamId = teamId;
  }

  get hasUnresolvedUploads() {
    void this.#contentStatus.current;
    return getDocStatus(this.#content.editor.state.doc).hasPlaceholder;
  }

  get canSave() {
    const meaningful = !(this.#title.isBlank && this.#content.isBlank);
    return meaningful && !this.hasUnresolvedUploads && !this.#saving;
  }

  requestClose(intent: "explicit" | "passive"): CloseDecision {
    if (intent === "passive") {
      if (this.hasUnresolvedUploads) return { type: "blocked", reason: "uploading" };
      if (this.#saving) return { type: "blocked", reason: "saving" };
      return { type: "close" };
    }

    return this.#title.isBlank && this.#content.isBlank ? { type: "close" } : { type: "confirm" };
  }

  save(): ComposerMutation | undefined {
    if (!this.canSave) return;

    this.#saving = true;
    const savePoint = this.#composition.captureSavePoint(
      this.#title.getJSON(),
      this.#content.getJSON(),
    );
    const { client, server } = this.#zero.mutate(
      mutators.postDraft.promote({
        id: savePoint.id,
        title: savePoint.title ?? this.#title.getJSON(),
        content: savePoint.content ?? this.#content.getJSON(),
        teamId: savePoint.teamId,
        updatedAt: savePoint.updatedAt,
      }),
    );
    const clientAcceptance = client
      .catch(() => ({ type: "error" as const }))
      .then((outcome) => {
        this.#saving = false;
        return outcome.type !== "error";
      });
    const serverSettlement = Promise.all([
      clientAcceptance,
      server.catch(() => ({ type: "error" as const })),
    ]).then(([accepted, outcome]) => {
      if (!(accepted && outcome.type !== "error")) return false;

      this.#composition.discardIfUnchanged(savePoint);
      return true;
    });

    return { client: clientAcceptance, server: serverSettlement };
  }

  discard(): void {
    this.#composition.reset();
  }

  beginPublish(): ComposerPublicationAttempt {
    const savePoint = this.#composition.captureSavePoint(
      this.#title.getJSON(),
      this.#content.getJSON(),
    );
    let replacement: LocalPostComposition | null = null;

    return {
      settleClient: (outcome) => {
        if (outcome === "accepted") replacement = this.#composition.rotate();
      },
      settleServer: (settlement) => {
        if (settlement.outcome === "accepted") return null;
        if (settlement.composerOpen || replacement === null) return null;

        return this.#composition.restoreIfUnchanged(replacement, savePoint)
          ? ({ type: "working" } as const)
          : null;
      },
    };
  }
}
