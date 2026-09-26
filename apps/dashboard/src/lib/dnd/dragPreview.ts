const PREVIEW_CLASS =
  "pointer-events-none fixed -top-[9999px] left-0 z-50 flex items-center rounded-md border bg-popover text-sm text-popover-foreground shadow-md";

interface DragPreviewOptions {
  readonly event: DragEvent;
  readonly content: Element;
  readonly bounds: DOMRect;
}

const rasterize = (image: HTMLImageElement) => {
  const rect = image.getBoundingClientRect();
  const scale = window.devicePixelRatio;
  const canvas = document.createElement("canvas");

  canvas.width = Math.round(rect.width * scale);
  canvas.height = Math.round(rect.height * scale);
  canvas.className = image.className;
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);

  return canvas;
};

const cloneWithRasterizedImages = (content: Element) => {
  const clone = content.cloneNode(true);
  const liveImages = Array.from(content.querySelectorAll("img"));

  if (!(clone instanceof Element)) return null;

  for (const [index, image] of Array.from(clone.querySelectorAll("img")).entries()) {
    const live = liveImages[index];

    if (live?.complete && live.naturalWidth > 0) image.replaceWith(rasterize(live));
    else image.remove();
  }

  return clone;
};

export const setDragPreview = ({ event, content, bounds }: DragPreviewOptions) => {
  const transfer = event.dataTransfer;
  const clone = cloneWithRasterizedImages(content);

  if (transfer === null || clone === null) return;

  const preview = document.createElement("div");

  preview.className = PREVIEW_CLASS;
  preview.style.width = `${bounds.width}px`;
  preview.append(clone);
  document.body.append(preview);
  transfer.setDragImage(preview, event.clientX - bounds.left, event.clientY - bounds.top);
  requestAnimationFrame(() => preview.remove());
};
