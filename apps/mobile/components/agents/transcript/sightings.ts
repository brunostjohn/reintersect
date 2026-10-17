const SIGHTING_LIMIT = 4000;

export const createSightings = (limit = SIGHTING_LIMIT) => {
  const seen = new Set<string>();

  const mark = (key: string) => {
    seen.delete(key);
    seen.add(key);

    const [oldest] = seen;

    if (seen.size > limit && oldest !== undefined) seen.delete(oldest);
  };

  return {
    has: (key: string) => seen.has(key),
    mark,
    first: (key: string) => {
      if (seen.has(key)) return false;
      mark(key);

      return true;
    },
  };
};

export const blockSightings = createSightings();

export const chainRowSightings = createSightings();

export const loadedChains = createSightings();
