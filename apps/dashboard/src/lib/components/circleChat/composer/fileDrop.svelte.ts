import { acceptDrag, acceptsDrag } from "$lib/dnd/dropRule";

export const createFileDrop = (onFiles: (files: ReadonlyArray<File>) => void) => {
  let depth = $state(0);

  return {
    get active() {
      return depth > 0;
    },
    enter: (event: DragEvent) => {
      if (acceptsDrag(event, "files")) depth += 1;
    },
    leave: (event: DragEvent) => {
      if (acceptsDrag(event, "files")) depth = Math.max(0, depth - 1);
    },
    over: (event: DragEvent) => {
      acceptDrag(event, "files");
    },
    drop: (event: DragEvent) => {
      depth = 0;

      const files = [...(event.dataTransfer?.files ?? [])];
      if (!acceptsDrag(event, "files") || files.length === 0) return;

      event.preventDefault();
      event.stopPropagation();
      onFiles(files);
    },
  };
};
