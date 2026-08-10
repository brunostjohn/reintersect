export const memoExtension = <TExtension>(create: () => TExtension): (() => TExtension) => {
  const cache: { instance?: TExtension } = {};

  return () => (cache.instance ??= create());
};
