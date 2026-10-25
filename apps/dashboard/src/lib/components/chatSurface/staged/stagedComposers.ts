import type { ComposerRestore, StagedComposer } from "./types";
import { joinBodies } from "./stagedContent";
import { releaseUploads } from "./stagedUploads";

const holdsContent = ({ body, uploads }: ComposerRestore) =>
  (body.content?.length ?? 0) > 0 || uploads.length > 0;

export const joinRestores = (first: ComposerRestore, second: ComposerRestore) => ({
  body: joinBodies(first.body, second.body),
  uploads: [...first.uploads, ...second.uploads],
});

export class StagedComposers {
  readonly #composers = new Map<string, StagedComposer>();
  readonly #restores = new Map<string, ComposerRestore>();

  register = (composerKey: string, composer: StagedComposer) => {
    const pending = this.#restores.get(composerKey);

    this.#composers.set(composerKey, composer);
    if (pending !== undefined) {
      this.#restores.delete(composerKey);
      this.restoreTo(composerKey, pending);
    }

    return () => {
      if (this.#composers.get(composerKey) === composer) this.#composers.delete(composerKey);
    };
  };

  isOpen = (composerKey: string) => this.#composers.get(composerKey)?.isBlank() === true;

  restoreTo = (composerKey: string, restore: ComposerRestore) => {
    const composer = this.#composers.get(composerKey);
    const pending = this.#restores.get(composerKey);

    if (!holdsContent(restore)) return;
    if (composer?.isBlank() === true) {
      composer.restore(restore);
      return;
    }

    this.#restores.set(
      composerKey,
      pending === undefined ? restore : joinRestores(pending, restore),
    );
  };

  clear = () => {
    for (const restore of this.#restores.values()) releaseUploads(restore.uploads);
    this.#restores.clear();
  };
}
