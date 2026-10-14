export const REORDER_DRAG_TYPE = "application/x-reintersect-reorder";

const FILES_DRAG_TYPE = "Files";

const ZONE_EFFECT = { reorder: "move", files: "copy" } as const;

export type DropZone = keyof typeof ZONE_EFFECT;

export interface DropRuleOptions {
  readonly types: ReadonlyArray<string>;
  readonly zone: DropZone;
}

interface DragOverTransfer {
  readonly types: ReadonlyArray<string>;
  dropEffect: DataTransfer["dropEffect"];
}

interface DragOverEvent {
  readonly dataTransfer: DragOverTransfer | null;
  readonly defaultPrevented: boolean;
  preventDefault(): void;
}

interface DragStartEvent {
  readonly dataTransfer: Pick<DataTransfer, "effectAllowed" | "setData"> | null;
}

export const isReorderDrag = (types: ReadonlyArray<string>) => types.includes(REORDER_DRAG_TYPE);

export const dropEffectFor = ({ types, zone }: DropRuleOptions) => {
  const accepted =
    zone === "reorder"
      ? isReorderDrag(types)
      : types.includes(FILES_DRAG_TYPE) && !isReorderDrag(types);

  return accepted ? ZONE_EFFECT[zone] : null;
};

export const acceptsDrag = (event: Pick<DragOverEvent, "dataTransfer">, zone: DropZone) =>
  dropEffectFor({ types: event.dataTransfer?.types ?? [], zone }) !== null;

export const acceptDrag = (event: DragOverEvent, zone: DropZone) => {
  const effect = dropEffectFor({ types: event.dataTransfer?.types ?? [], zone });

  if (event.dataTransfer === null || effect === null) return false;

  event.preventDefault();
  event.dataTransfer.dropEffect = effect;

  return true;
};

export const guardUnclaimedDrop = (event: DragOverEvent) => {
  if (event.defaultPrevented || event.dataTransfer === null) return;
  if (isReorderDrag(event.dataTransfer.types)) return;

  event.preventDefault();
  event.dataTransfer.dropEffect = "none";
};

export const markReorderDrag = (event: DragStartEvent) => {
  if (event.dataTransfer === null) return;

  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData(REORDER_DRAG_TYPE, "");
};

export const reorderSource = (element: HTMLElement) => {
  element.addEventListener("dragstart", markReorderDrag);

  return () => element.removeEventListener("dragstart", markReorderDrag);
};
