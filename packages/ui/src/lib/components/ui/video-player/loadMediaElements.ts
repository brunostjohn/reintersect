const loader: { pending: Promise<void> | null; loaded: boolean } = { pending: null, loaded: false };

export const mediaElementsLoaded = () => loader.loaded;

export const loadMediaElements = () => {
  loader.pending ??= Promise.all([
    import("@mux/mux-video"),
    import("media-chrome"),
    import("media-chrome/menu"),
  ]).then(
    () => {
      loader.loaded = true;
    },
    (error: unknown) => {
      loader.pending = null;
      throw error;
    },
  );

  return loader.pending;
};
