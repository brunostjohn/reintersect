import type {
  SidebarMoveDirection,
  SidebarSectionEdge,
  SidebarSectionKey,
} from "$lib/preferences/types";
import { Array, Equivalence } from "effect";
import { placeSection } from "$lib/preferences/sidebarLayout";

export type SectionDropEdge = "top" | "bottom";

export interface SectionPlacement {
  readonly anchor: SidebarSectionKey;
  readonly edge: SidebarSectionEdge;
}

export interface SectionDragPreview {
  readonly key: SidebarSectionKey;
  readonly order: ReadonlyArray<SidebarSectionKey>;
}

export interface PreviewMoveOptions {
  readonly preview: SectionDragPreview;
  readonly target: SidebarSectionKey;
  readonly edge: SectionDropEdge;
}

export interface NeighbourPlacementOptions {
  readonly visible: ReadonlyArray<SidebarSectionKey>;
  readonly key: SidebarSectionKey;
  readonly direction: SidebarMoveDirection;
}

export const sameSectionOrder = Array.getEquivalence(Equivalence.string);

export const previewMove = ({ preview, target, edge }: PreviewMoveOptions) => {
  if (target === preview.key) return preview;

  const order = placeSection({
    order: preview.order,
    key: preview.key,
    anchor: target,
    edge: edge === "top" ? "before" : "after",
  });

  return order === preview.order ? preview : { key: preview.key, order };
};

export const neighbourPlacement = ({
  visible,
  key,
  direction,
}: NeighbourPlacementOptions): SectionPlacement | null => {
  const index = visible.indexOf(key);
  const anchor = index === -1 ? undefined : visible[direction === "up" ? index - 1 : index + 1];

  if (anchor === undefined) return null;

  return { anchor, edge: direction === "up" ? "before" : "after" };
};
