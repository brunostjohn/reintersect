import type { CodingPreviewRow } from "./types";
import { ROOT_PATH } from "./previewAddress";

export interface BrowserTabTarget {
  readonly id: string;
  readonly kind: string;
  readonly targetId: string | null;
  readonly path: string | null;
  readonly title: string;
}

interface PlanPreviewShowOptions {
  readonly tab: BrowserTabTarget;
  readonly tabs: ReadonlyArray<BrowserTabTarget>;
  readonly target: Pick<CodingPreviewRow, "id">;
  readonly requestedPath: string | undefined;
  readonly title: string;
}

export const planPreviewShow = ({
  tab,
  tabs,
  target,
  requestedPath,
  title,
}: PlanPreviewShowOptions) => {
  const moved = target.id !== tab.targetId;
  const elsewhere = moved
    ? tabs.find(({ kind, targetId }) => kind === "browser" && targetId === target.id)
    : undefined;
  const destination = elsewhere ?? tab;
  const showing = destination.targetId === target.id;
  const path = requestedPath ?? elsewhere?.path ?? ROOT_PATH;
  const changed = !showing || path !== (destination.path ?? ROOT_PATH);

  return {
    moved,
    path,
    activate: elsewhere?.id,
    navigate: changed
      ? {
          id: destination.id,
          targetId: target.id,
          path,
          title: showing ? destination.title : title,
        }
      : undefined,
  };
};
