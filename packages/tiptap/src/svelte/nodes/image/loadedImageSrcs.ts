const loadedImageSrcs = new Set<string>();

export const markImageSrcLoaded = (src: string | undefined) => {
  if (src) loadedImageSrcs.add(src);
};

export const isImageSrcLoaded = (src: string | undefined) =>
  src !== undefined && loadedImageSrcs.has(src);
