export const incrementCount = (counts: Map<string, number>, key: string) => {
  counts.set(key, (counts.get(key) ?? 0) + 1);
};

export const decrementAndDeleteAtZero = (counts: Map<string, number>, key: string) => {
  const next = (counts.get(key) ?? 1) - 1;
  if (next <= 0) {
    counts.delete(key);
    return true;
  }

  counts.set(key, next);
  return false;
};

export const firstN = <T>(iterable: Iterable<T>, limit: number) => {
  const items: T[] = [];
  for (const item of iterable) {
    if (items.length >= limit) break;
    items.push(item);
  }
  return items;
};

export const firstOf = <T>(iterable: Iterable<T>) => {
  const [first] = iterable;
  return first ?? null;
};
