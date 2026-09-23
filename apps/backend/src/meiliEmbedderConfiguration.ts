const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isSubsetOf = (desired: unknown, current: unknown): boolean => {
  if (Array.isArray(desired)) {
    return (
      Array.isArray(current) &&
      desired.length === current.length &&
      desired.every((item, index) => isSubsetOf(item, current[index]))
    );
  }

  if (isRecord(desired)) {
    return (
      isRecord(current) &&
      Object.entries(desired).every(
        ([key, nested]) => Object.hasOwn(current, key) && isSubsetOf(nested, current[key]),
      )
    );
  }

  return Object.is(desired, current);
};

export const embedderSettingsMatch = (current: unknown, desired: unknown) =>
  isSubsetOf(desired, current);
