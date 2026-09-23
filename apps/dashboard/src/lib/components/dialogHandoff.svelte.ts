import { composerState } from "$lib/components/composer/composerState.svelte";
import { paletteState } from "$lib/components/palette/paletteState.svelte";

type HandoffOrigin = "palette" | "composer";

interface OpenComposerFromPaletteOptions {
  readonly circleId?: string;
}

const createDialogHandoff = () => {
  let origin = $state<HandoffOrigin | null>(null);

  return {
    openComposerFromPalette({ circleId }: OpenComposerFromPaletteOptions = {}) {
      origin = "palette";
      paletteState.open = false;
      composerState.openFrom({ circleId, entrypoint: "palette" });
    },
    openPaletteFromComposer() {
      if (!composerState.open) return false;

      origin = "composer";
      composerState.open = false;
      paletteState.openFrom({ entrypoint: "keyboard_shortcut" });

      return true;
    },
    settle() {
      origin = null;
    },
    resume() {
      if (paletteState.open && composerState.open) {
        origin = null;
        paletteState.close();

        return;
      }

      if (origin === null || paletteState.open || composerState.open) return;

      const target = origin;
      origin = null;
      if (target === "palette") paletteState.open = true;
      else composerState.open = true;
    },
  };
};

export const dialogHandoff = createDialogHandoff();
