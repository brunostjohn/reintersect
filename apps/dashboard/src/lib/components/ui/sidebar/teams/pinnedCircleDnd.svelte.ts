import type { SidebarCircleSignal } from "./types";
import { useCirclePins } from "$lib/components/circlesAll/circlePins.svelte";
import { PinnedRowDnd } from "$lib/dnd/pinnedRowDnd.svelte";

export class PinnedCircleDnd extends PinnedRowDnd<SidebarCircleSignal> {
  constructor(signals: () => ReadonlyArray<SidebarCircleSignal>) {
    super({
      rows: () =>
        signals().map((signal) => ({
          id: signal.teamId,
          position: signal.pinPosition ?? "",
          signal,
        })),
      pins: useCirclePins(),
      handle: "[data-pinned-circle]",
    });
  }
}
