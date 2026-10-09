import type { LoadedImage } from "#render/types.ts";
import { Facehash } from "@reintersect/facehash";
import { flushSync, mount, unmount } from "svelte";

const FALLBACK_BACKGROUND = "#3b82f6";

const FACEHASH_PX = 192;

const RASTER_PX = 256;

const BACKGROUND = /background-color:\s*([^;"]+)/;

const FACE_PLANE = /<svg[\s\S]*<\/svg>/;

const FOREIGN_OBJECTS = /<foreignObject[\s\S]*?<\/foreignObject>/g;

const COMMENTS = /<!--[\s\S]*?-->/g;

const PLANE_STYLE = /<svg([^>]*?)style="[^"]*"/;

const GLOW =
  // i18n-ignore: SVG gradient markup
  '<defs><radialGradient id="fh-glow" cx="50%" cy="50%" r="100%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.15"/><stop offset="0.6" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>';

const loaded = new Map<string, Promise<LoadedImage>>();

export const facehashInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

export const facehashSvg = (markup: string) => {
  const background = BACKGROUND.exec(markup)?.[1].trim() ?? FALLBACK_BACKGROUND;
  const plane = (FACE_PLANE.exec(markup)?.[0] ?? "")
    .replace(FOREIGN_OBJECTS, "")
    .replace(COMMENTS, "")
    .replace(PLANE_STYLE, '<svg$1color="#000000"');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${FACEHASH_PX}" height="${FACEHASH_PX}">${GLOW}<rect width="100" height="100" fill="${background}"/><rect width="100" height="100" fill="url(#fh-glow)"/>${plane}</svg>`;
};

const renderFacehash = (memberId: string, name: string) => {
  const target = document.createElement("div");
  const face = mount(Facehash, {
    target,
    props: { id: memberId, initials: facehashInitials(name), intensity3d: "medium", size: "100%" },
  });

  flushSync();

  const markup = target.innerHTML;

  void unmount(face);

  return markup;
};

const rasterise = (image: HTMLImageElement): LoadedImage => {
  const canvas = document.createElement("canvas");

  canvas.width = RASTER_PX;
  canvas.height = RASTER_PX;
  canvas.getContext("2d")?.drawImage(image, 0, 0, RASTER_PX, RASTER_PX);

  return { image: canvas, width: RASTER_PX, height: RASTER_PX };
};

const decodeSvg = (svg: string) => {
  const image = new Image();

  image.decoding = "async";
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  return image.decode().then(() => rasterise(image));
};

export const facehashImage = (memberId: string, name: string) => {
  const image =
    loaded.get(memberId) ??
    Promise.resolve().then(() => decodeSvg(facehashSvg(renderFacehash(memberId, name))));

  loaded.set(memberId, image);

  return image;
};
